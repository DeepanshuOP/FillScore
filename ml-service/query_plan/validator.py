"""validate(payload, now) -> (plan | None, reason). Nothing is repaired: a payload is a plan that the closed schema accepts and the clock allows,
or it is refused with a short fixed reason code.

Codes: not_an_object, unknown_field, unknown_value, bad_format, bad_type, missing_field, out_of_range, bad_threshold, hours_incomplete,
hours_order, window_inverted, window_in_future, empty_plan (and "ok").

Decision on an unconstrained scan: a plan with no filter (symbol, side, type, status, size bucket, hours, window, cost threshold) AND no sort is
refused as `empty_plan`: it selects nothing and orders nothing, so it is not a question. A sort alone ("my 10 costliest orders") is a question
and is allowed; the limit is always at most 200 and the executor reads at most 5,000 orders.
"""
from __future__ import annotations

import datetime as dt
from typing import Any

from pydantic import ValidationError

from query_plan.schema import QueryPlan, Refusal, parse_model_reply

OK = "ok"
_CODES = {"bad_type", "bad_format", "bad_threshold", "hours_incomplete", "hours_order", "window_inverted"}
_BY_TYPE = {"extra_forbidden": "unknown_field", "literal_error": "unknown_value", "missing": "missing_field", "string_pattern_mismatch": "bad_format",
            "greater_than_equal": "out_of_range", "less_than_equal": "out_of_range", "greater_than": "out_of_range", "less_than": "out_of_range",
            "finite_number": "out_of_range"}


def _code(exc: ValidationError) -> str:
    err = exc.errors()[0]
    if err["type"] == "value_error":
        msg = str(err.get("msg", "")).removeprefix("Value error, ")
        return msg if msg in _CODES else "bad_format"
    return _BY_TYPE.get(err["type"], "bad_type")


def _has_a_filter_or_sort(p: QueryPlan) -> bool:
    return any(v is not None for v in (p.symbol, p.side, p.order_type, p.status, p.size_bucket, p.utc_hour_from, p.window, p.cost, p.sort))


def validate_reply(payload: Any, now: dt.datetime) -> tuple[str, QueryPlan | None, str]:
    """("plan", plan, "ok") | ("refusal", None, reason) | ("invalid", None, code)."""
    if not isinstance(payload, dict):
        return "invalid", None, "not_an_object"
    try:
        parsed = parse_model_reply(payload)
    except ValidationError as exc:
        return "invalid", None, _code(exc)
    except ValueError as exc:
        return "invalid", None, str(exc) if str(exc) in _CODES | {"not_an_object"} else "bad_type"
    if isinstance(parsed, Refusal):
        return "refusal", None, parsed.reason
    if parsed.window is not None and parsed.window.to > now:
        return "invalid", None, "window_in_future"
    if not _has_a_filter_or_sort(parsed):
        return "invalid", None, "empty_plan"
    return "plan", parsed, OK


def validate(payload: Any, now: dt.datetime) -> tuple[QueryPlan | None, str]:
    if isinstance(payload, dict) and payload.get("refuse") is True:
        return None, "unknown_field"                    # a refusal is not a plan; use validate_reply
    kind, plan, reason = validate_reply(payload, now)
    return (plan, OK) if kind == "plan" else (None, reason)
