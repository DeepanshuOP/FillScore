"""Print tiles: raw prints in a quantized binary form. Pure functions.

Time and price are lossless (milliseconds; whole ticks of 0.01 USD). Size is lossy on purpose: a print keeps only the power-of-two
bucket of its quantity in units of 1e-5 BTC. A reader draws the print at its true time and price and never needs the exact size.

Binary form (little endian): u32 print count; one byte each for the width of the time column (1, 2 or 4, unsigned) and of the price
column (1, 2 or 4, signed); then the time steps (each print minus the previous, the first minus the tile start), the prices in ticks
relative to a reference, and one flag byte per print: bucket * 2 + 1 for a buyer-initiated print, bucket * 2 for a seller-initiated one.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from measure.data.aggtrades import AggTradeWindow

from .density import price_ticks, qty_units


@dataclass(frozen=True)
class DecodedPrints:
    ts_ms: np.ndarray
    price_ticks: np.ndarray
    buyer_initiated: np.ndarray
    bucket: np.ndarray


def bucket_range(bucket: int) -> tuple[int, int]:
    """Half-open range [lo, hi) of quantity, in units of 1e-5 BTC, that a bucket stands for."""
    return 1 << bucket, 1 << (bucket + 1)


def _uwidth(m: int) -> int:
    return 1 if m < 2**8 else 2 if m < 2**16 else 4 if m < 2**32 else _fail("a time step does not fit in 4 bytes")


def _swidth(lo: int, hi: int) -> int:
    if -(2**7) <= lo and hi < 2**7:
        return 1
    if -(2**15) <= lo and hi < 2**15:
        return 2
    if -(2**31) <= lo and hi < 2**31:
        return 4
    return _fail("a price does not fit in 4 bytes relative to the reference")


def _fail(msg: str):
    raise ValueError(msg)


def encode_prints(window: AggTradeWindow, t0_ms: int, ref_ticks: int) -> bytes:
    n = len(window)
    if n == 0:
        return (0).to_bytes(4, "little") + bytes([1, 1])
    if int(window.ts_ms[0]) < t0_ms:
        raise ValueError("a print is before the tile start")
    units = qty_units(window.qty)
    if (units < 1).any():
        raise ValueError("a quantity is below one unit of 1e-5 BTC")
    bucket = np.floor(np.log2(units)).astype(np.int64)
    if np.any((1 << bucket) > units) or np.any(units >= (1 << (bucket + 1))):   # guard against float log2 at a power of two
        bucket = np.array([int(u).bit_length() - 1 for u in units], dtype=np.int64)
    if bucket.max() > 127:
        raise ValueError("a size bucket does not fit in 7 bits")
    step = np.diff(window.ts_ms, prepend=t0_ms)
    rel = price_ticks(window.price) - ref_ticks
    tw, pw = _uwidth(int(step.max())), _swidth(int(rel.min()), int(rel.max()))
    flags = (bucket * 2 + (~window.is_buyer_maker).astype(np.int64)).astype(np.uint8)
    return n.to_bytes(4, "little") + bytes([tw, pw]) + step.astype(f"<u{tw}").tobytes() + rel.astype(f"<i{pw}").tobytes() + flags.tobytes()


def decode_prints(raw: bytes, t0_ms: int, ref_ticks: int) -> DecodedPrints:
    n = int.from_bytes(raw[:4], "little")
    tw, pw = raw[4], raw[5]
    pos = 6
    step = np.frombuffer(raw, dtype=f"<u{tw}", count=n, offset=pos).astype(np.int64)
    pos += n * tw
    rel = np.frombuffer(raw, dtype=f"<i{pw}", count=n, offset=pos).astype(np.int64)
    pos += n * pw
    flags = np.frombuffer(raw, dtype=np.uint8, count=n, offset=pos).astype(np.int64)
    pos += n
    if pos != len(raw):
        raise ValueError("trailing bytes in a print tile")
    return DecodedPrints(t0_ms + np.cumsum(step), ref_ticks + rel, (flags & 1).astype(bool), flags >> 1)
