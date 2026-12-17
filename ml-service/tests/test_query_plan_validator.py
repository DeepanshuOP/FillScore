"""F03 validator: validate(payload, now) -> (plan | None, reason). Each refusal has a fixed short reason code; nothing is repaired."""
from __future__ import annotations

import datetime as dt

import pytest

from query_plan.validator import OK, validate, validate_reply

NOW = dt.datetime(2026, 12, 17, 12, 0, tzinfo=dt.timezone.utc)


def test_a_good_plan_returns_the_plan_and_ok():
    plan, reason = validate({"symbol": "SOLUSDT", "utc_hour_from": 0, "utc_hour_to": 5}, NOW)
    assert reason == OK == "ok" and plan.symbol == "SOLUSDT" and plan.limit == 20


@pytest.mark.parametrize("payload, code", [
    ({"symbol": "SOLUSDT", "target": 1}, "unknown_field"),
    ({"side": "HOLD"}, "unknown_value"),
    ({"status": "MAYBE"}, "unknown_value"),
    ({"symbol": "sol usdt"}, "bad_format"),
    ({"utc_hour_from": 24, "utc_hour_to": 24}, "out_of_range"),
    ({"utc_hour_from": 3}, "hours_incomplete"),
    ({"utc_hour_to": 3}, "hours_incomplete"),
    ({"utc_hour_from": 23, "utc_hour_to": 1}, "hours_order"),
    ({"symbol": "BTCUSDT", "limit": 201}, "out_of_range"),
    ({"symbol": "BTCUSDT", "limit": 0}, "out_of_range"),
    ({"cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps"}}, "bad_threshold"),
    ({"cost": {"metric": "total_bps", "op": "gt", "versus": "median", "value": 2.0}}, "bad_threshold"),
    ({"cost": {"metric": "fees_bps", "op": "lt", "versus": "fixed_bps", "value": -1.0}}, "bad_threshold"),     # a negative fee threshold is meaningless
    ({"cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps", "value": 100000.0}}, "out_of_range"),
    ({"cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps", "value": float("nan")}}, "out_of_range"),
    ({"cost": {"metric": "total_bps", "op": "gt"}}, "missing_field"),
    ({"window": {"from": "2024-01-31T00:00:00Z", "to": "2024-01-01T00:00:00Z"}}, "window_inverted"),
    ({"window": {"from": "last week", "to": "2024-01-01T00:00:00Z"}}, "bad_format"),
    ({"window": {"from": "2024-01-01T00:00:00Z"}}, "missing_field"),
    ({}, "empty_plan"),
    ({"limit": 5}, "empty_plan"),                                  # nothing to select by and nothing to order by
    ("SELECT * FROM orders", "not_an_object"),
    (None, "not_an_object"),
    ([{"symbol": "BTCUSDT"}], "not_an_object"),
])
def test_each_refusal_has_its_fixed_reason_code(payload, code):
    plan, reason = validate(payload, NOW)
    assert plan is None and reason == code


def test_a_window_ending_after_now_is_refused_with_its_reason():
    # now is 2026-12-17 12:00Z; a window ending one second later is in the future, a window ending exactly at now is not
    future = {"window": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-17T12:00:01Z"}}
    assert validate(future, NOW) == (None, "window_in_future")
    assert validate({"window": {"from": "2027-01-01T00:00:00Z", "to": "2027-01-31T00:00:00Z"}}, NOW) == (None, "window_in_future")
    plan, reason = validate({"window": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-17T12:00:00Z"}}, NOW)
    assert reason == "ok" and plan.window.to == NOW


def test_a_window_with_an_offset_is_compared_in_utc():
    # 2026-12-17T13:30+02:00 is 11:30Z, before now; 2026-12-17T14:30+02:00 is 12:30Z, after now
    assert validate({"window": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-17T13:30:00+02:00"}}, NOW)[1] == "ok"
    assert validate({"window": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-17T14:30:00+02:00"}}, NOW) == (None, "window_in_future")


def test_a_sort_alone_is_enough_and_a_limit_alone_is_not():
    assert validate({"sort": {"by": "cost_usd", "direction": "desc"}, "limit": 10}, NOW)[1] == "ok"
    assert validate({"limit": 10}, NOW) == (None, "empty_plan")


def test_validate_reply_tells_a_plan_a_refusal_and_an_invalid_reply_apart():
    kind, plan, reason = validate_reply({"symbol": "SOLUSDT"}, NOW)
    assert (kind, plan.symbol, reason) == ("plan", "SOLUSDT", "ok")
    assert validate_reply({"refuse": True, "reason": "forward_looking"}, NOW) == ("refusal", None, "forward_looking")
    assert validate_reply({"refuse": True, "reason": "because"}, NOW) == ("invalid", None, "unknown_value")
    assert validate_reply({"refuse": False, "reason": None, "symbol": "SOLUSDT", "limit": 20}, NOW)[0] == "plan"
    assert validate_reply({"symbol": "x"}, NOW) == ("invalid", None, "bad_format")
    assert validate_reply("an error class", NOW) == ("invalid", None, "not_an_object")
