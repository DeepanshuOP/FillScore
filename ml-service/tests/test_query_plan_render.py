"""F03 renderer: the sentence and the chips are built from the validated plan only; a digit in the sentence is a digit of the plan (or of the
fixed size-bucket label the plan names)."""
from __future__ import annotations

import re

from query_plan.render import chips, plan_in_words
from query_plan.schema import QueryPlan

P1 = QueryPlan.model_validate({"symbol": "SOLUSDT", "order_type": "MARKET", "utc_hour_from": 22, "utc_hour_to": 23,
                               "cost": {"metric": "total_bps", "op": "gt", "versus": "median"}, "sort": {"by": "total_bps", "direction": "desc"}})
P2 = QueryPlan.model_validate({"side": "SELL", "status": "FILLED", "size_bucket": "10k-100k", "symbol": "BTCUSDT",
                               "window": {"from": "2024-01-01T00:00:00Z", "to": "2024-01-31T23:59:59Z"},
                               "cost": {"metric": "execution_bps", "op": "lt", "versus": "fixed_bps", "value": 2.5},
                               "sort": {"by": "time", "direction": "asc"}, "limit": 5})
P3 = QueryPlan.model_validate({"sort": {"by": "cost_usd", "direction": "desc"}, "limit": 10, "utc_hour_from": 9, "utc_hour_to": 9})


def test_the_sentence_of_the_example_plan():
    assert plan_in_words(P1) == "Market orders on SOLUSDT, UTC hours 22 to 23, with a total cost above the median, costliest first, at most 20."


def test_the_sentence_of_a_plan_with_every_filter():
    assert plan_in_words(P2) == ("Sell orders on BTCUSDT, status filled, notional 10,000 to under 100,000 USD, created from 2024-01-01 00:00 UTC "
                                 "to 2024-01-31 23:59 UTC, with an execution cost below 2.5 bps, oldest first, at most 5.")


def test_the_sentence_of_a_plan_with_a_sort_and_one_hour_only():
    assert plan_in_words(P3) == "Orders in UTC hour 9, largest cost in USD first, at most 10."
    assert plan_in_words(QueryPlan.model_validate({"symbol": "ETHUSDT"})) == "Orders on ETHUSDT, newest first, at most 20."


def test_the_chips_of_three_plans():
    assert chips(P1) == [
        {"id": "symbol", "label": "Symbol: SOLUSDT", "field": "symbol", "value": "SOLUSDT"},
        {"id": "order_type", "label": "Order type: MARKET", "field": "order_type", "value": "MARKET"},
        {"id": "hours", "label": "UTC hours: 22 to 23", "field": "utc_hours", "value": {"from": 22, "to": 23}},
        {"id": "cost", "label": "Total cost above the median", "field": "cost", "value": {"metric": "total_bps", "op": "gt", "versus": "median"}},
        {"id": "sort", "label": "Sort: costliest first", "field": "sort", "value": {"by": "total_bps", "direction": "desc"}},
        {"id": "limit", "label": "At most 20", "field": "limit", "value": 20},
    ]
    assert chips(P3) == [
        {"id": "hours", "label": "UTC hours: 9 to 9", "field": "utc_hours", "value": {"from": 9, "to": 9}},
        {"id": "sort", "label": "Sort: largest cost in USD first", "field": "sort", "value": {"by": "cost_usd", "direction": "desc"}},
        {"id": "limit", "label": "At most 10", "field": "limit", "value": 10},
    ]
    assert [c["id"] for c in chips(P2)] == ["symbol", "side", "status", "size_bucket", "window", "cost", "sort", "limit"]
    assert chips(P2)[6] == {"id": "sort", "label": "Sort: oldest first", "field": "sort", "value": {"by": "time", "direction": "asc"}}
    assert chips(P2)[5]["label"] == "Execution cost below 2.5 bps" and chips(P2)[5]["value"] == {"metric": "execution_bps", "op": "lt", "versus": "fixed_bps", "value": 2.5}
    assert chips(P2)[4]["value"] == {"from": "2024-01-01T00:00:00Z", "to": "2024-01-31T23:59:59Z"}


def test_every_number_in_the_sentence_comes_from_the_plan():
    # P1 numbers: hours 22, 23 and the limit 20; P2: 10,000 and 100,000 (the bucket label), 2024-01-01 00:00, 2024-01-31 23:59, 2.5, 5
    def numbers(s):
        return re.findall(r"\d[\d,.:-]*\d|\d", s)

    assert numbers(plan_in_words(P1)) == ["22", "23", "20"]
    assert numbers(plan_in_words(P2)) == ["10,000", "100,000", "2024-01-01", "00:00", "2024-01-31", "23:59", "2.5", "5"]
    assert numbers(plan_in_words(P3)) == ["9", "10"]
    assert numbers(plan_in_words(QueryPlan.model_validate({"symbol": "BTCUSDT", "limit": 7}))) == ["7"]
