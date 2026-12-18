"""The figures of one order for the lab page: mid, effective half-spread, realized spread and price impact at 1, 15, 60 and 300 s,
each in bps and in dollars, as served text. Pure functions.

The per-fill bps come from `measure.enrich_fill.measure_fill` (the code that scores accounts). The dollars are summed directly from
prices and quantities. An order whose fills share one millisecond and one side has one mid, so the order's bps is the
quantity-weighted mean of its fills' bps, which equals the bps of its average price. A value that cannot be measured is None.

Dollars: D x (fill - mid) x qty summed over the fills (effective); realized uses the later mid in place of the mid; impact is
D x (later mid - mid) x qty. Effective = realized + impact holds in dollars exactly as in bps (checked at run time).
"""
from __future__ import annotations

import math
from typing import Sequence

from measure.benchmarks import quote_at
from measure.data.aggtrades import AggTradeWindow
from measure.enrich_fill import HORIZONS_S, FillInput, measure_fill
from measure.metrics import IDENTITY_TOL, IdentityError

MINUS = "\u2212"


def fmt_bps(v: float) -> str:
    s = f"{abs(v):.2f}"
    if s == "0.00":
        return s
    return ("+" if v > 0 else MINUS) + s


def fmt_usd(v: float) -> str:
    a = abs(v)
    s = f"{a:.4f}" if 0 < a < 0.10 else f"{a:.2f}"      # four decimals below $0.10, so a cost of $0.0137 is not shown as $0.01
    if float(s) == 0.0:
        return "$0.00"
    return ("+" if v > 0 else MINUS) + "$" + s


def fmt_usd4(v: float) -> str:
    s = f"{abs(v):.4f}"
    return "$0.0000" if float(s) == 0.0 else ("+" if v > 0 else MINUS) + "$" + s


def fmt_money(v: float) -> str:
    """An unsigned-style amount with a true minus when negative: $2.60, −$0.04."""
    s = f"{abs(v):,.2f}"
    return ("$" + s) if float(s.replace(",", "")) == 0.0 or v >= 0 else MINUS + "$" + s


def fmt_price(v: float, dp: int = 2) -> str:
    return f"{v:,.{dp}f}"


def fee_figure(fees_usd: Sequence[float], notionals: Sequence[float]) -> dict:
    """The order's fee: the sum of the stored per-fill `feeUsd`, and that sum over the executed notional (price x quantity summed) in bps."""
    if not fees_usd or len(fees_usd) != len(notionals):
        raise ValueError("a fee needs one fee and one notional per fill")
    notional = sum(notionals)
    if not notional > 0:
        raise ValueError("the executed notional must be positive")
    usd = sum(fees_usd)
    bps = usd / notional * 1e4
    return {"usd": usd, "bps": bps, "text": {"usd": fmt_money(usd), "usd4": f"${usd:.4f}", "bps": f"{bps:.2f}"}}


def _quote(window: AggTradeWindow, t_ms: int) -> dict:
    q = quote_at(window, t_ms)
    return {
        "mid": q.mid, "quality": q.quality,
        "ask": {"price": q.ask, "tsMs": t_ms - q.ask_age_ms} if q.ask is not None else None,
        "bid": {"price": q.bid, "tsMs": t_ms - q.bid_age_ms} if q.bid is not None else None,
    }


def _identity(name: str, lhs: float, a: float, b: float) -> None:
    if abs(lhs - (a + b)) > IDENTITY_TOL * max(1.0, abs(lhs), abs(a), abs(b)):
        raise IdentityError(f"{name}: {lhs!r} != {a!r} + {b!r}")


def order_figures(fills: Sequence[FillInput], window: AggTradeWindow, tick: float) -> dict:
    if not fills:
        raise ValueError("an order needs at least one fill")
    if len({f.ts_ms for f in fills}) != 1:
        raise ValueError("the fills must share the same millisecond")
    if len({f.side for f in fills}) != 1:
        raise ValueError("the fills must be on one side")
    side, t = fills[0].side, fills[0].ts_ms
    qty = sum(f.qty for f in fills)
    avg = sum(f.price * f.qty for f in fills) / qty
    recs = [measure_fill(f, window, tick) for f in fills]
    out = {
        "side": side, "sideLabel": "BUY" if side == 1 else "SELL", "tsMs": t, "qty": qty, "avgPrice": avg,
        "fills": [{"tradeId": f.trade_id, "qty": f.qty, "price": f.price} for f in fills],
        "quote": _quote(window, t), "effective": None, "horizons": {},
    }
    mid = recs[0]["mid"]
    if mid is None:
        return out
    w = lambda vals: sum(f.qty * v for f, v in zip(fills, vals)) / qty          # quantity-weighted mean
    eff_usd = sum(side * (f.price - mid) * f.qty for f in fills)
    eff_bps = w([r["effHalfBps"] for r in recs])
    if abs(eff_bps - eff_usd / (mid * qty) * 1e4) > 1e-9 * max(1.0, abs(eff_bps)):
        raise IdentityError("effective bps and effective dollars disagree")
    out["effective"] = {"bps": eff_bps, "usd": eff_usd}
    for h in HORIZONS_S:
        r = [rec["realized"][str(h)] for rec in recs]
        i = [rec["impact"][str(h)] for rec in recs]
        if any(x is None for x in r) or any(x is None for x in i):
            out["horizons"][str(h)] = None
            continue
        later = _quote(window, t + h * 1000)
        m2 = later["mid"]
        real_usd = sum(side * (f.price - m2) * f.qty for f in fills)
        imp_usd = side * (m2 - mid) * qty
        rb, ib = w(r), w(i)
        _identity(f"bps at {h} s", eff_bps, rb, ib)
        _identity(f"usd at {h} s", eff_usd, real_usd, imp_usd)
        out["horizons"][str(h)] = {"laterMid": later, "realizedBps": rb, "impactBps": ib, "realizedUsd": real_usd, "impactUsd": imp_usd}
    for k, v in out["horizons"].items():
        if v is not None and not all(math.isfinite(x) for x in (v["realizedBps"], v["impactBps"], v["realizedUsd"], v["impactUsd"])):
            raise ValueError(f"non-finite figure at {k} s")
    return out
