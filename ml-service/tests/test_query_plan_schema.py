"""F03 schema: a closed pydantic model. Anything outside it is a validation error, never a silently dropped field."""
from __future__ import annotations

import datetime as dt

import pytest
from pydantic import ValidationError

from query_plan.schema import REFUSAL_REASONS, QueryPlan, Refusal, parse_model_reply

GOOD = {"symbol": "SOLUSDT", "order_type": "MARKET", "utc_hour_from": 22, "utc_hour_to": 23,
        "cost": {"metric": "total_bps", "op": "gt", "versus": "median"},
        "sort": {"by": "total_bps", "direction": "desc"}, "limit": 10}


def test_a_good_plan_is_accepted_and_defaults_are_filled():
    p = QueryPlan.model_validate(GOOD)
    assert p.symbol == "SOLUSDT" and p.order_type == "MARKET" and p.utc_hour_from == 22 and p.utc_hour_to == 23
    assert p.cost.versus == "median" and p.cost.value is None and p.sort.by == "total_bps" and p.limit == 10
    assert p.side is None and p.status is None and p.size_bucket is None and p.window is None
    assert QueryPlan.model_validate({"symbol": "BTCUSDT"}).limit == 20          # the default limit


def test_the_window_takes_iso_utc_strings_and_round_trips_with_a_z():
    p = QueryPlan.model_validate({"window": {"from": "2024-01-01T00:00:00Z", "to": "2024-01-31T23:59:59+00:00"}})
    assert p.window.from_ == dt.datetime(2024, 1, 1, tzinfo=dt.timezone.utc)
    assert p.window.to == dt.datetime(2024, 1, 31, 23, 59, 59, tzinfo=dt.timezone.utc)
    assert p.model_dump(mode="json", by_alias=True, exclude_none=True)["window"] == {"from": "2024-01-01T00:00:00Z", "to": "2024-01-31T23:59:59Z"}


@pytest.mark.parametrize("bad", [
    {"symbol": "SOLUSDT", "price_target": 5},                                   # unknown field
    {"symbol": "solusdt"},                                                      # not uppercase
    {"symbol": "S"},                                                            # too short
    {"side": "HOLD"},                                                           # unknown enum
    {"order_type": "ICEBERG"},
    {"status": "MAYBE"},
    {"size_bucket": "huge"},
    {"utc_hour_from": 24, "utc_hour_to": 24},                                   # hour 24
    {"utc_hour_from": -1, "utc_hour_to": 3},
    {"utc_hour_from": 5},                                                       # half a range
    {"utc_hour_from": 23, "utc_hour_to": 2},                                    # a wrap is not expressible
    {"symbol": "BTCUSDT", "limit": 201},
    {"symbol": "BTCUSDT", "limit": 0},
    {"symbol": "BTCUSDT", "limit": "5"},                                        # a string is not an integer here
    {"cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps"}},       # fixed_bps without a value
    {"cost": {"metric": "total_bps", "op": "gt", "versus": "median", "value": 3.0}},   # a value with median
    {"cost": {"metric": "slippage", "op": "gt", "versus": "median"}},           # unknown metric
    {"cost": {"metric": "total_bps", "op": "ge", "versus": "median"}},          # unknown operator
    {"cost": {"metric": "total_bps", "op": "gt", "versus": "median", "extra": 1}},
    {"sort": {"by": "price", "direction": "asc"}},
    {"window": {"from": "2024-01-01", "to": "2024-01-31"}},                     # no time and no zone
    {"window": {"from": "2024-01-31T00:00:00Z", "to": "2024-01-01T00:00:00Z"}}, # from after to
])
def test_a_plan_outside_the_closed_schema_is_rejected(bad):
    with pytest.raises(ValidationError):
        QueryPlan.model_validate(bad)


def test_parse_model_reply_accepts_a_plan_or_a_refusal_and_nothing_else():
    assert isinstance(parse_model_reply(GOOD), QueryPlan)
    r = parse_model_reply({"refuse": True, "reason": "field_not_available"})
    assert isinstance(r, Refusal) and r.reason == "field_not_available"
    assert set(REFUSAL_REASONS) == {"field_not_available", "forward_looking", "advice", "not_about_orders", "not_expressible"}
    for bad in ({"refuse": True, "reason": "because"}, {"refuse": True}, {"refuse": True, "reason": "advice", "price_target": 5}, ["plan"], "plan"):
        with pytest.raises((ValidationError, ValueError)):
            parse_model_reply(bad)


# Rules 1.1.0, fix 1 of 3: null is absent. In 1.0.0 the recorded reply of q06 was refused as bad_type for `"limit": null`.
@pytest.mark.parametrize("payload, expected", [
    ({"symbol": "SOLUSDT", "limit": None}, QueryPlan(symbol="SOLUSDT")),                      # null limit: the default, 20
    ({"symbol": "SOLUSDT", "side": None, "sort": None}, QueryPlan(symbol="SOLUSDT")),
    ({"refuse": None, "reason": None, "symbol": "SOLUSDT"}, QueryPlan(symbol="SOLUSDT")),     # a null flag is no flag
    ({"refuse": None, "symbol": "SOLUSDT", "limit": None}, QueryPlan(symbol="SOLUSDT")),
])
def test_a_null_field_is_read_as_an_absent_field(payload, expected):
    assert parse_model_reply(payload) == expected


# Rules 1.1.0, fix 2 of 3: beside refuse:true the plan fields say nothing, whatever they hold. A key the schema does not name is still an error.
@pytest.mark.parametrize("beside", [
    {"symbol": "BTCUSDT"},
    {"limit": 5},
    {"symbol": "not a symbol", "utc_hour_from": 99},
    {"side": "BUY", "cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps", "value": 0}, "sort": {"by": "time", "direction": "desc"},
     "window": {"from": "2026-12-17T00:00:00Z", "to": "2026-12-17T23:59:59Z"}, "status": "FILLED", "order_type": "MARKET", "size_bucket": "lt1k"},
])
def test_plan_fields_beside_a_refusal_are_ignored(beside):
    assert parse_model_reply({"refuse": True, "reason": "advice", **beside}) == Refusal(refuse=True, reason="advice")


def test_the_flat_strict_form_of_the_reply_is_read_as_a_plan_or_a_refusal():
    # the strict response format cannot express a union, so plan fields and the refusal flag share one object; nulls are absent fields
    flat_plan = {"refuse": False, "reason": None, "symbol": "SOLUSDT", "side": None, "order_type": None, "status": None, "size_bucket": None,
                 "utc_hour_from": None, "utc_hour_to": None, "cost": None, "window": None, "sort": None, "limit": 20}
    assert parse_model_reply(flat_plan) == QueryPlan(symbol="SOLUSDT")
    flat_refusal = {**flat_plan, "refuse": True, "reason": "not_about_orders", "symbol": None}
    assert parse_model_reply(flat_refusal) == Refusal(refuse=True, reason="not_about_orders")
