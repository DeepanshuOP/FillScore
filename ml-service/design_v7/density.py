"""Density tiles: prints binned into time-price cells, counted and summed by aggressor side. Pure functions.

A cell is (column, row). Column = (ts - t0) // dt. Row = (price in ticks - p0) // dp, where a tick is 0.01 USD (BTCUSDT).
Quantities are whole numbers of 1e-5 BTC (the exchange's quantity step), so every sum is exact: nothing here is a float.
A print outside the grid is an error. The cells are sparse and sorted by (column, row).

Binary form (little endian): u32 cell count; six bytes, the width (1, 2 or 4 bytes) of each column array; then the arrays in the
order time-step, row, buy count, sell count, buy volume, sell volume. Time-step is the column minus the previous cell's column.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from measure.data.aggtrades import AggTradeWindow

TICK = 0.01
QTY_UNIT = 1e-5
_NAMES = ("ti", "pi", "buy_n", "sell_n", "buy_vol", "sell_vol")


@dataclass(frozen=True)
class Grid:
    t0_ms: int
    dt_ms: int
    n_t: int
    p0_ticks: int
    dp_ticks: int
    n_p: int


@dataclass(frozen=True)
class DensityCells:
    ti: np.ndarray
    pi: np.ndarray
    buy_n: np.ndarray
    sell_n: np.ndarray
    buy_vol: np.ndarray
    sell_vol: np.ndarray


def price_ticks(price: np.ndarray) -> np.ndarray:
    t = np.rint(np.asarray(price, dtype=np.float64) / TICK).astype(np.int64)
    if len(t) and float(np.max(np.abs(price - t * TICK))) > 1e-6:
        raise ValueError("a price is not on the 0.01 tick grid")
    return t


def qty_units(qty: np.ndarray) -> np.ndarray:
    q = np.rint(np.asarray(qty, dtype=np.float64) / QTY_UNIT).astype(np.int64)
    if len(q) and float(np.max(np.abs(qty - q * QTY_UNIT))) > 1e-9:
        raise ValueError("a quantity is not a whole number of 1e-5 units")
    return q


def bin_density(window: AggTradeWindow, grid: Grid) -> DensityCells:
    empty = np.zeros(0, dtype=np.int64)
    if len(window) == 0:
        return DensityCells(empty, empty, empty, empty, empty, empty)
    ti = (window.ts_ms - grid.t0_ms) // grid.dt_ms
    pi = (price_ticks(window.price) - grid.p0_ticks) // grid.dp_ticks
    if (window.ts_ms < grid.t0_ms).any() or ti.max() >= grid.n_t or pi.min() < 0 or pi.max() >= grid.n_p:
        raise ValueError("a print is outside the grid")
    units = qty_units(window.qty)
    buy = ~window.is_buyer_maker                       # buyer was the aggressor
    key = ti * grid.n_p + pi
    uniq, inv = np.unique(key, return_inverse=True)
    n = len(uniq)
    buy_n = np.bincount(inv, weights=buy, minlength=n).astype(np.int64)
    sell_n = np.bincount(inv, weights=~buy, minlength=n).astype(np.int64)
    # integer sums: np.add.at on int64 keeps them exact (bincount weights are float64)
    buy_vol, sell_vol = np.zeros(n, dtype=np.int64), np.zeros(n, dtype=np.int64)
    np.add.at(buy_vol, inv[buy], units[buy])
    np.add.at(sell_vol, inv[~buy], units[~buy])
    return DensityCells(uniq // grid.n_p, uniq % grid.n_p, buy_n, sell_n, buy_vol, sell_vol)


def _width(a: np.ndarray) -> int:
    m = int(a.max()) if len(a) else 0
    if m < 0:
        raise ValueError("negative value in an unsigned column")
    if m < 2**8:
        return 1
    if m < 2**16:
        return 2
    if m < 2**32:
        return 4
    raise ValueError("a column does not fit in 4 bytes")


def encode_density(c: DensityCells) -> bytes:
    step = np.diff(c.ti, prepend=0) if len(c.ti) else c.ti
    cols = [step, c.pi, c.buy_n, c.sell_n, c.buy_vol, c.sell_vol]
    widths = [_width(a) for a in cols]
    out = bytearray(len(c.ti).to_bytes(4, "little"))
    out += bytes(widths)
    for a, w in zip(cols, widths):
        out += np.asarray(a).astype(f"<u{w}").tobytes()
    return bytes(out)


def decode_density(raw: bytes) -> DensityCells:
    n = int.from_bytes(raw[:4], "little")
    widths = list(raw[4:10])
    pos, cols = 10, []
    for w in widths:
        cols.append(np.frombuffer(raw, dtype=f"<u{w}", count=n, offset=pos).astype(np.int64))
        pos += n * w
    if pos != len(raw):
        raise ValueError("trailing bytes in a density tile")
    return DensityCells(np.cumsum(cols[0]), *cols[1:])
