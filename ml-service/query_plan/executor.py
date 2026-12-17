"""execute(plan, rows, now): a PURE function over already loaded rows. Every figure in the result is computed here; the model never sees a row.

Row shape (built by query_plan/rows.py from `orders` and `order_measurements`):
  {orderId, symbol, side "BUY"|"SELL", orderType, status, createdAt (aware datetime, naive = UTC, or ISO string),
   shortfall: {totalBps, executionBps, feesBps, intendedNotional} | None, unmeasuredReason}

Rules (versioned with QUERY_PLAN_RULES_VERSION):
- At most MAX_SCAN (5,000) rows are read, in the order given; `truncatedScan` is True when more were offered.
- Filters on symbol, side, order type, status, UTC hour of creation (inclusive range) and the time window (both ends inclusive) apply first.
- A row with no measured total (no shortfall, or a null total or notional) is never a zero: it is skipped and counted in `unmeasuredSkipped`
  when it passes those filters. The size bucket and the cost threshold need a measurement, so they are applied to measured rows only.
- POPULATION = the measured rows of the scan that match all NON-cost filters (symbol, side, type, status, hours, window, size bucket).
  `medianTotalBps` is the median of their total bps; a threshold "versus median" compares with the median of ITS metric over the same
  population (`thresholdMedianBps`), the order itself included. "above"/"below" are strict. The median of an even count is the mean of the two
  middle values.
- cost_usd = totalBps * intendedNotional / 10000. `totalCostUsd` sums it over ALL matched rows, not only those shown.
- No population: medians are None and `insufficientData` is True. No matched row: `totalCostUsd` is None. Never a 0 standing in for "unknown".
- Sort: by the key and direction of the plan; with no sort, newest first; ties break on orderId ascending. `shown` holds at most plan.limit rows.
"""
from __future__ import annotations

import datetime as dt
import statistics
from typing import Any

from query_plan.schema import QueryPlan
from scoring_v2.components import notional_bucket

MAX_SCAN = 5000
MEDIAN_BASIS = "measured orders of the account that match the other filters (everything except the cost threshold)"
_METRIC_KEY = {"total_bps": "totalBps", "execution_bps": "executionBps", "fees_bps": "feesBps"}


def _when(v: Any) -> dt.datetime:
    d = v if isinstance(v, dt.datetime) else dt.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    return d.replace(tzinfo=dt.timezone.utc) if d.tzinfo is None else d.astimezone(dt.timezone.utc)


def _iso(d: dt.datetime) -> str:
    return d.isoformat().replace("+00:00", "Z")


def _num(v: Any) -> float | None:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def execute(plan: QueryPlan, rows: list[dict], now: dt.datetime) -> dict:
    if plan.window is not None and plan.window.to > now:
        raise ValueError("window_in_future")
    scan = rows[:MAX_SCAN]
    unmeasured = 0
    population: list[dict] = []
    for r in scan:
        when = _when(r["createdAt"])
        if plan.symbol and r.get("symbol") != plan.symbol:
            continue
        if plan.side and r.get("side") != plan.side:
            continue
        if plan.order_type and r.get("orderType") != plan.order_type:
            continue
        if plan.status and r.get("status") != plan.status:
            continue
        if plan.utc_hour_from is not None and not (plan.utc_hour_from <= when.hour <= plan.utc_hour_to):
            continue
        if plan.window is not None and not (plan.window.from_ <= when <= plan.window.to):
            continue
        sf = r.get("shortfall") or {}
        total, notional = _num(sf.get("totalBps")), _num(sf.get("intendedNotional"))
        if total is None or notional is None:
            unmeasured += 1
            continue
        if plan.size_bucket and notional_bucket(notional) != plan.size_bucket:
            continue
        metric = total
        if plan.cost is not None:
            metric = _num(sf.get(_METRIC_KEY[plan.cost.metric]))
            if metric is None:
                unmeasured += 1
                continue
        population.append({"row": r, "when": when, "total": total, "notional": notional, "metric": metric,
                           "exec": _num(sf.get("executionBps")), "fees": _num(sf.get("feesBps")), "usd": total * notional / 10000})

    median_total = statistics.median(p["total"] for p in population) if population else None
    threshold_median = None
    matched = population
    if plan.cost is not None:
        if plan.cost.versus == "median":
            threshold_median = statistics.median(p["metric"] for p in population) if population else None
            limit_value = threshold_median
        else:
            limit_value = plan.cost.value
        if limit_value is None:
            matched = []
        elif plan.cost.op == "gt":
            matched = [p for p in population if p["metric"] > limit_value]
        else:
            matched = [p for p in population if p["metric"] < limit_value]

    key = {"total_bps": lambda p: p["total"], "cost_usd": lambda p: p["usd"], "notional": lambda p: p["notional"], "time": lambda p: p["when"]}
    by, direction = (plan.sort.by, plan.sort.direction) if plan.sort else ("time", "desc")
    ordered = sorted(matched, key=lambda p: p["row"]["orderId"])                       # tie-break first (sorts are stable)
    ordered = sorted(ordered, key=key[by], reverse=(direction == "desc"))           # reverse=True keeps equal keys in their id order
    shown = [{"orderId": p["row"]["orderId"], "symbol": p["row"].get("symbol"), "side": p["row"].get("side"), "orderType": p["row"].get("orderType"),
              "status": p["row"].get("status"), "createdAt": _iso(p["when"]), "notional": p["notional"], "totalBps": p["total"],
              "executionBps": p["exec"], "feesBps": p["fees"], "costUsd": p["usd"]} for p in ordered[:plan.limit]]
    return {"matched": len(matched), "shown": shown, "medianTotalBps": median_total, "thresholdMedianBps": threshold_median,
            "totalCostUsd": sum(p["usd"] for p in matched) if matched else None, "scanned": len(scan), "unmeasuredSkipped": unmeasured,
            "truncatedScan": len(rows) > MAX_SCAN, "measuredInScope": len(population), "insufficientData": not population,
            "medianBasis": MEDIAN_BASIS}

