"""F03 executor: a pure function over loaded rows. The fixture is tests/query_plan_fixtures.py (12 measured orders o1..o12, two unmeasured o13, o14);
every expected figure below is computed by hand from that table, the arithmetic is in the comment of each test.

Conventions under test (query_plan/executor.py docstring):
- scan at most 5,000 rows, in the order given; `truncatedScan` says when more were offered;
- the median population = the MEASURED rows of the scan that match the NON-cost filters (symbol, side, type, status, hours, window, size bucket);
- a row with no measurement is never a zero: it is skipped and counted in `unmeasuredSkipped` when it passes symbol/side/type/status/hours/window;
- cost_usd = totalBps * intendedNotional / 10000; no sort means newest first; ties break on orderId ascending.
"""
from __future__ import annotations

import datetime as dt

import pytest

from query_plan.executor import MAX_SCAN, execute
from query_plan.schema import QueryPlan
from tests.query_plan_fixtures import NOW, fixture_rows, row

ROWS = fixture_rows()


def run(plan: dict, rows=None):
    return execute(QueryPlan.model_validate(plan), ROWS if rows is None else rows, NOW)


def ids(res) -> list[str]:
    return [r["orderId"] for r in res["shown"]]


def test_symbol_filter_counts_medians_totals_and_unmeasured():
    # SOLUSDT measured: o1 12, o2 6, o3 2, o9 7, o10 15 -> 5 orders; o13 is SOL but unmeasured -> skipped, counted
    # median of 2,6,7,12,15 = 7; cost: 12*500/1e4 0.6 + 6*2000/1e4 1.2 + 2*800/1e4 0.16 + 7*900/1e4 0.63 + 15*12000/1e4 18 = 20.59
    # newest first: o10 (01-05 23:59), o9 (01-05 05:59), o3 (01-02), o2 (01-01 23:30), o1 (01-01 22:10)
    res = run({"symbol": "SOLUSDT"})
    assert ids(res) == ["o10", "o9", "o3", "o2", "o1"]
    assert (res["matched"], res["scanned"], res["unmeasuredSkipped"], res["truncatedScan"], res["measuredInScope"]) == (5, 14, 1, False, 5)
    assert res["medianTotalBps"] == 7.0 and res["totalCostUsd"] == pytest.approx(20.59) and res["thresholdMedianBps"] is None
    assert res["insufficientData"] is False


def test_the_shown_row_carries_code_computed_figures_only():
    res = run({"symbol": "SOLUSDT", "side": "SELL", "order_type": "MARKET"})
    # only o10: 15.0 bps on 12,000 -> 15 * 12000 / 10000 = 18.0 USD
    assert res["shown"] == [{"orderId": "o10", "symbol": "SOLUSDT", "side": "SELL", "orderType": "MARKET", "status": "FILLED",
                             "createdAt": "2024-01-05T23:59:00Z", "notional": 12000.0, "totalBps": 15.0, "executionBps": 10.0, "feesBps": 5.0,
                             "costUsd": 18.0}]


def test_side_filter():
    # SELL measured: o3 2, o5 1.5, o7 20, o10 15, o12 10; no unmeasured sell. median of 1.5,2,10,15,20 = 10
    # cost 0.16 + 7.5 (1.5*50000/1e4) + 300 (20*150000/1e4) + 18 + 60 (10*60000/1e4) = 385.66
    res = run({"side": "SELL"})
    assert ids(res) == ["o12", "o10", "o7", "o5", "o3"]
    assert (res["matched"], res["unmeasuredSkipped"], res["medianTotalBps"]) == (5, 0, 10.0)
    assert res["totalCostUsd"] == pytest.approx(385.66)


def test_order_type_filter():
    # LIMIT measured: o3 2, o5 1.5, o6 4, o8 3; o13 LIMIT unmeasured. median of 1.5,2,3,4 = (2+3)/2 = 2.5; cost 0.16+7.5+2+0.9 = 10.56
    res = run({"order_type": "LIMIT"})
    assert ids(res) == ["o8", "o6", "o5", "o3"]
    assert (res["matched"], res["unmeasuredSkipped"], res["medianTotalBps"]) == (4, 1, 2.5)
    assert res["totalCostUsd"] == pytest.approx(10.56)


def test_hour_range_is_inclusive_and_uses_utc_hours():
    # hours 22..23: o1 22:10, o2 23:30, o4 22:45, o7 22:00, o10 23:59 (o14 22:30 is unmeasured -> counted, o13 13:00 is out)
    # median of 12,6,9,20,15 -> 6,9,12,15,20 = 12; cost 0.6+1.2+18+300+18 = 337.8
    res = run({"utc_hour_from": 22, "utc_hour_to": 23})
    assert ids(res) == ["o10", "o7", "o4", "o2", "o1"]
    assert (res["matched"], res["unmeasuredSkipped"], res["medianTotalBps"]) == (5, 1, 12.0)
    assert res["totalCostUsd"] == pytest.approx(337.8)
    # hours 0..5: o11 00:00, o9 05:59, o3 03:00 (hour 5 includes 05:59, hour 6 would not). median of 5,7,2 = 5; cost 0.2+0.63+0.16 = 0.99
    res = run({"utc_hour_from": 0, "utc_hour_to": 5})
    assert ids(res) == ["o11", "o9", "o3"] and res["medianTotalBps"] == 5.0 and res["totalCostUsd"] == pytest.approx(0.99)
    # a single hour
    assert ids(run({"utc_hour_from": 10, "utc_hour_to": 10})) == ["o5"]


def test_size_bucket_filter_and_unmeasured_orders_cannot_be_sized():
    # 10k-100k: o4 20000, o5 50000, o10 12000, o12 60000 (o7 150000 is ge100k, o2 2000 is 1k-10k)
    # median of 9, 1.5, 15, 10 -> 1.5,9,10,15 = 9.5; cost 18+7.5+18+60 = 103.5; o13 and o14 have no notional -> skipped and counted: 2
    res = run({"size_bucket": "10k-100k"})
    assert ids(res) == ["o12", "o10", "o5", "o4"] and res["medianTotalBps"] == 9.5 and res["totalCostUsd"] == pytest.approx(103.5)
    assert res["unmeasuredSkipped"] == 2
    assert ids(run({"size_bucket": "ge100k"})) == ["o7"]
    assert ids(run({"size_bucket": "1k-10k"})) == ["o8", "o6", "o2"]          # 3000 (01-04 09:00), 5000 (01-03), 2000 (01-01)
    assert ids(run({"size_bucket": "lt1k"})) == ["o11", "o9", "o3", "o1"]     # 400, 900, 800, 500 by time


def test_status_filter():
    res = run({"status": "CANCELED"})
    # only o6: 4.0 bps on 5000 -> 4*5000/1e4 = 2.0
    assert ids(res) == ["o6"] and res["medianTotalBps"] == 4.0 and res["totalCostUsd"] == 2.0 and res["unmeasuredSkipped"] == 0


def test_time_window_is_inclusive_at_both_ends():
    # 2024-01-02T00:00Z .. 2024-01-04T23:59:59Z: o3, o4, o5, o6, o7, o8 (o2 01-01 23:30 is before, o9 01-05 is after)
    # median of 2,9,1.5,4,20,3 -> 1.5,2,3,4,9,20 = (3+4)/2 = 3.5; cost 0.16+18+7.5+2+300+0.9 = 328.56
    res = run({"window": {"from": "2024-01-02T00:00:00Z", "to": "2024-01-04T23:59:59Z"}})
    assert ids(res) == ["o7", "o8", "o6", "o5", "o4", "o3"] and res["medianTotalBps"] == 3.5 and res["totalCostUsd"] == pytest.approx(328.56)
    # an order created exactly at `from` and exactly at `to` is inside
    assert ids(run({"window": {"from": "2024-01-02T03:00:00Z", "to": "2024-01-02T03:00:00Z"}})) == ["o3"]


def test_cost_threshold_versus_the_median_of_the_non_cost_population():
    # no non-cost filter: population = the 12 measured orders; totals sorted 1.5,2,3,4,5,6,7,9,10,12,15,20 -> median (6+7)/2 = 6.5
    # above 6.5: o1 12, o4 9, o7 20, o9 7, o10 15, o12 10 -> 6 orders; cost 0.6+18+300+0.63+18+60 = 397.23
    res = run({"cost": {"metric": "total_bps", "op": "gt", "versus": "median"}, "sort": {"by": "total_bps", "direction": "desc"}})
    assert ids(res) == ["o7", "o10", "o1", "o12", "o4", "o9"]
    assert res["matched"] == 6 and res["medianTotalBps"] == 6.5 and res["thresholdMedianBps"] == 6.5 and res["measuredInScope"] == 12
    assert res["totalCostUsd"] == pytest.approx(397.23) and res["unmeasuredSkipped"] == 2
    # below 6.5: o2 6, o3 2, o5 1.5, o6 4, o8 3, o11 5 -> 6 orders, newest first
    res = run({"cost": {"metric": "total_bps", "op": "lt", "versus": "median"}})
    assert ids(res) == ["o11", "o8", "o6", "o5", "o3", "o2"]


def test_the_median_is_taken_before_the_cost_threshold_and_after_the_other_filters():
    # SOL + MARKET + hours 22..23 population: o1 12, o2 6, o10 15 -> median 12 (o9 is hour 5, o3 is LIMIT)
    # strictly above 12: only o10 (o1 equals the median and is not above it)
    res = run({"symbol": "SOLUSDT", "order_type": "MARKET", "utc_hour_from": 22, "utc_hour_to": 23,
               "cost": {"metric": "total_bps", "op": "gt", "versus": "median"}})
    assert ids(res) == ["o10"] and res["thresholdMedianBps"] == 12.0 and res["measuredInScope"] == 3 and res["matched"] == 1
    # size bucket lt1k is a non-cost filter: population o1 12, o3 2, o9 7, o11 5 -> 2,5,7,12 -> median (5+7)/2 = 6; above 6: o1, o9
    res = run({"size_bucket": "lt1k", "cost": {"metric": "total_bps", "op": "gt", "versus": "median"}})
    assert ids(res) == ["o9", "o1"] and res["thresholdMedianBps"] == 6.0 and res["measuredInScope"] == 4


def test_threshold_on_other_metrics_and_fixed_bps():
    # execution bps below fixed 0: only o3 (-1.0); the median is not used, so thresholdMedianBps is None
    res = run({"cost": {"metric": "execution_bps", "op": "lt", "versus": "fixed_bps", "value": 0.0}})
    assert ids(res) == ["o3"] and res["thresholdMedianBps"] is None
    # fees above their median: fees 4,3,3,4,1,2,5,2,3,5,2,4 -> sorted 1,2,2,2,3,3,3,4,4,4,5,5 -> (3+3)/2 = 3; above 3: o1 4, o4 4, o7 5, o10 5, o12 4
    res = run({"cost": {"metric": "fees_bps", "op": "gt", "versus": "median"}})
    assert ids(res) == ["o12", "o10", "o7", "o4", "o1"] and res["thresholdMedianBps"] == 3.0
    # total above fixed 9 (strict): o1 12, o7 20, o10 15, o12 10 (o4 is exactly 9); by USD cost: o7 300, o12 60, o10 18, o1 0.6
    res = run({"cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps", "value": 9.0}, "sort": {"by": "cost_usd", "direction": "desc"}})
    assert ids(res) == ["o7", "o12", "o10", "o1"] and res["totalCostUsd"] == pytest.approx(378.6) and res["medianTotalBps"] == 6.5


def test_sort_by_each_key_and_direction():
    # notional ascending: 400 o11, 500 o1, 800 o3 ...
    assert ids(run({"sort": {"by": "notional", "direction": "asc"}, "limit": 3})) == ["o11", "o1", "o3"]
    assert ids(run({"sort": {"by": "notional", "direction": "desc"}, "limit": 2})) == ["o7", "o12"]                  # 150000, 60000
    # total bps
    assert ids(run({"sort": {"by": "total_bps", "direction": "asc"}, "limit": 2})) == ["o5", "o3"]                   # 1.5, 2
    assert ids(run({"sort": {"by": "total_bps", "direction": "desc"}, "limit": 2})) == ["o7", "o10"]                 # 20, 15
    # cost in USD: o3 0.16, o11 0.2, o1 0.6 are the three smallest; o7 300, o12 60 the largest
    assert ids(run({"sort": {"by": "cost_usd", "direction": "asc"}, "limit": 3})) == ["o3", "o11", "o1"]
    assert ids(run({"sort": {"by": "cost_usd", "direction": "desc"}, "limit": 2})) == ["o7", "o12"]
    # time
    assert ids(run({"sort": {"by": "time", "direction": "asc"}, "limit": 2})) == ["o1", "o2"]
    assert ids(run({"sort": {"by": "time", "direction": "desc"}, "limit": 2})) == ["o12", "o11"]     # 01-06 12:00, then 01-06 00:00 (o13/o14 unmeasured)


def test_the_limit_cuts_what_is_shown_not_what_is_counted():
    # 12 measured orders; cost total = 0.6+1.2+0.16+18+7.5+2+300+0.9+0.63+18+0.2+60 = 409.19 over all of them, not over the 3 shown
    res = run({"sort": {"by": "notional", "direction": "asc"}, "limit": 3})
    assert len(res["shown"]) == 3 and res["matched"] == 12 and res["totalCostUsd"] == pytest.approx(409.19) and res["medianTotalBps"] == 6.5


def test_an_empty_result_has_no_aggregate_and_says_so():
    # ETH SELL LIMIT: o7 is ETH SELL but MARKET -> no row; the population is empty
    res = run({"symbol": "ETHUSDT", "side": "SELL", "order_type": "LIMIT"})
    assert res["matched"] == 0 and res["shown"] == [] and res["medianTotalBps"] is None and res["totalCostUsd"] is None
    assert res["insufficientData"] is True and res["measuredInScope"] == 0 and res["unmeasuredSkipped"] == 0
    # a population exists but nothing is above the threshold: the median is shown, the total is None (not 0)
    res = run({"cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps", "value": 500.0}})
    assert res["matched"] == 0 and res["totalCostUsd"] is None and res["medianTotalBps"] == 6.5 and res["insufficientData"] is False


def test_an_unmeasured_order_is_skipped_and_counted_never_a_zero():
    only_unmeasured = [r for r in ROWS if r["orderId"] == "o13"]
    res = run({"symbol": "SOLUSDT"}, only_unmeasured)
    assert res["matched"] == 0 and res["shown"] == [] and res["unmeasuredSkipped"] == 1 and res["scanned"] == 1
    assert res["medianTotalBps"] is None and res["totalCostUsd"] is None and res["insufficientData"] is True
    # a threshold below zero must not pick up an unmeasured order as a 0: o13/o14 never appear
    res = run({"cost": {"metric": "total_bps", "op": "lt", "versus": "fixed_bps", "value": 1000.0}})
    assert "o13" not in ids(res) and "o14" not in ids(res) and res["matched"] == 12
    # a measured row whose shortfall has no total (null) is treated the same way
    odd = row("x1", "SOLUSDT", "BUY", "MARKET", "FILLED", "2024-01-01T01:00:00Z", 100.0, None, None, None)
    res = run({"symbol": "SOLUSDT"}, [odd])
    assert res["matched"] == 0 and res["unmeasuredSkipped"] == 1


def test_the_scan_stops_at_5000_rows_and_says_so():
    assert MAX_SCAN == 5000
    base = dt.datetime(2024, 1, 1, tzinfo=dt.timezone.utc)
    rows = [row(f"g{i:05d}", "BTCUSDT", "BUY", "MARKET", "FILLED", base + dt.timedelta(minutes=i), 1000.0, 1.0 if i < 5000 else 100.0, 1.0, 0.0)
            for i in range(5200)]
    # the first 5000 rows (total 1.0) are scanned; the last 200 (total 100.0) are never read.
    # all totals tie at 1.0, so sort by total desc breaks ties on orderId ascending: g00000, g00001, g00002
    # cost = 5000 orders * 1.0 * 1000 / 1e4 = 500.0 USD
    res = run({"symbol": "BTCUSDT", "sort": {"by": "total_bps", "direction": "desc"}, "limit": 3}, rows)
    assert res["scanned"] == 5000 and res["truncatedScan"] is True and res["matched"] == 5000
    assert ids(res) == ["g00000", "g00001", "g00002"] and res["medianTotalBps"] == 1.0 and res["totalCostUsd"] == pytest.approx(500.0)
    # exactly 5000 offered: nothing is cut
    res = run({"symbol": "BTCUSDT"}, rows[:5000])
    assert res["scanned"] == 5000 and res["truncatedScan"] is False


def test_a_window_ending_after_now_never_reaches_the_executor_and_is_refused_here_too():
    plan = QueryPlan.model_validate({"window": {"from": "2024-01-01T00:00:00Z", "to": "2024-03-01T00:00:00Z"}})      # NOW is 2024-02-01
    with pytest.raises(ValueError, match="window_in_future"):
        execute(plan, ROWS, NOW)


def test_ties_break_on_the_order_id_and_the_input_is_not_mutated():
    a = row("b", "BTCUSDT", "BUY", "MARKET", "FILLED", "2024-01-01T00:00:00Z", 1000.0, 5.0, 1.0, 1.0)
    b = row("a", "BTCUSDT", "BUY", "MARKET", "FILLED", "2024-01-01T00:00:00Z", 1000.0, 5.0, 1.0, 1.0)
    rows = [a, b]
    res = run({"symbol": "BTCUSDT"}, rows)
    assert ids(res) == ["a", "b"] and rows == [a, b]
