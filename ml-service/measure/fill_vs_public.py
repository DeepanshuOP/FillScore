"""Each fill against the public trades (orders of 2026-12-03, step 4; PROPOSAL §4 row 2).

The rule is the one of the broker-file check (csv_import/check.py) with one difference, stated: the check falls back to the last trade
when only one side printed; this value does not. A fill is compared with the mid of the two sides or not at all.

    mid  = mean of the last buyer-initiated and the last seller-initiated public print strictly before the fill
           (a print at the fill's own millisecond is excluded), each at most MAX_QUOTE_AGE_MS older than the fill
    bps  = side x (fill - mid) / mid x 10,000       (measure.metrics.fill_vs_public_bps, the registered, published formula)

Positive = the fill was worse than the mid (paid above it on a buy, sold below it on a sell). A fill with no print on one side within 5 s
has bps None and a reason: it is never counted as zero. Prints whose aggregate ids are not consecutive raise DataGapError (a hole may
hide the very print the rule needs); a window that was cut on purpose (the stored demo prints keep the 60 nearest the fills) says so with
`check_ids=False` and is then a lower bound on coverage, as LOG §AN says.

METHOD_VERSION changes when this rule changes; every result carries it.
"""
from __future__ import annotations

import math

import numpy as np

from .benchmarks import MAX_QUOTE_AGE_MS
from .data.aggtrades import AggTradeWindow
from .data.rest import DataGapError
from .metrics import fill_vs_public_bps

METHOD_VERSION = "fill-vs-public/1"
REASON_ONE_SIDE = "no public trade on one side within 5 s"


def _last_before(window: AggTradeWindow, t_ms: int, buyer_initiated: bool) -> float | None:
    """Price of the last print on one aggressor side with ts < t_ms and age <= MAX_QUOTE_AGE_MS, or None."""
    n = int(np.searchsorted(window.ts_ms, t_ms, side="left"))          # prints [0, n) have ts < t
    idx = window.side_index(buyer_initiated)
    k = int(np.searchsorted(idx, n, side="left")) - 1
    if k < 0:
        return None
    i = int(idx[k])
    return float(window.price[i]) if int(t_ms - window.ts_ms[i]) <= MAX_QUOTE_AGE_MS else None


def _check_ids(window: AggTradeWindow) -> None:
    ids = window.agg_id
    if len(ids) > 1:
        gaps = np.flatnonzero(np.diff(ids) != 1)
        if len(gaps):
            g = int(gaps[0])
            raise DataGapError(f"{window.symbol}: aggregate trade id {int(ids[g]) + 1} is missing between {int(ids[g])} and {int(ids[g + 1])}")


def fill_vs_public(side: int, price: float, ts_ms: int, window: AggTradeWindow, *, check_ids: bool = True) -> dict:
    if isinstance(side, bool) or side not in (1, -1):
        raise ValueError("side must be +1 (buy) or -1 (sell)")
    if isinstance(price, bool) or not isinstance(price, (int, float)) or not math.isfinite(price) or price <= 0:
        raise ValueError(f"price must be a positive finite number, got {price!r}")
    if isinstance(ts_ms, bool) or not isinstance(ts_ms, int):
        raise ValueError("ts_ms must be an integer")
    if check_ids:
        _check_ids(window)
    ask, bid = _last_before(window, ts_ms, True), _last_before(window, ts_ms, False)
    out = {"bps": None, "mid": None, "side": "buy" if side == 1 else "sell", "reason": REASON_ONE_SIDE, "methodVersion": METHOD_VERSION}
    if ask is None or bid is None:
        return out
    # "+ 0.0" turns a negative zero (a sell exactly at the mid: -1 x 0.0) into 0.0, so no signed zero reaches a stored value or a JSON file
    out.update(bps=fill_vs_public_bps(side, float(price), ask, bid) + 0.0, mid=(ask + bid) / 2.0, reason=None)
    return out
