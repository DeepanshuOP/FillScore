"""The closed schema of a query plan (F03). Every model is `extra="forbid"`: a field the schema does not name is an error, never dropped.

A plan only describes PAST orders: filters, one cost comparison, a sort and a limit. It has no forward-looking field. The values come from the
real data: sides and statuses from backend/src/models/Order.ts (ORDER_STATUSES), order types from the Binance spot order types that the orders
collection stores in `type` (LIMIT, MARKET, STOP_LOSS, STOP_LOSS_LIMIT, TAKE_PROFIT, TAKE_PROFIT_LIMIT, LIMIT_MAKER; Binance Spot API
"Order types", not re-fetched here), size buckets from scoring_v2.components.NOTIONAL_BUCKETS (lt1k, 1k-10k, 10k-100k, ge100k).

Hours are UTC hours of the order's creation time, `utc_hour_from <= utc_hour_to`, both inclusive, both or neither. A range that wraps midnight
(22 to 5) is NOT expressible: the model must refuse it (reason "not_expressible"). Window times are ISO-8601 UTC strings with a zone, both
ends inclusive; a window ending after `now` is refused by validator.py (it needs the clock).

The reply of the model is a plan or a refusal, described in words in the prompt (no provider JSON schema: rules 1.1.0). `parse_model_reply`
reads null as absent and ignores plan fields beside `refuse: true`.
"""
from __future__ import annotations

import datetime as dt
import re
from typing import Annotated, Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StringConstraints, field_serializer, field_validator, model_validator

from scoring_v2.components import NOTIONAL_BUCKETS

SIDES = ("BUY", "SELL")
ORDER_TYPES = ("MARKET", "LIMIT", "STOP_LOSS", "STOP_LOSS_LIMIT", "TAKE_PROFIT", "TAKE_PROFIT_LIMIT", "LIMIT_MAKER")
STATUSES = ("NEW", "PENDING_NEW", "PARTIALLY_FILLED", "FILLED", "CANCELED", "PENDING_CANCEL", "REJECTED", "EXPIRED", "EXPIRED_IN_MATCH")
SIZE_BUCKETS = tuple(name for _edge, name in NOTIONAL_BUCKETS) + ("ge100k",)
METRICS = ("total_bps", "execution_bps", "fees_bps")
SORT_KEYS = ("total_bps", "cost_usd", "notional", "time")
REFUSAL_REASONS = ("field_not_available", "forward_looking", "advice", "not_about_orders", "not_expressible")
FIELD_NAMES = ("symbol", "side", "order_type", "status", "size_bucket", "utc_hours", "window", "cost", "sort", "limit")
MAX_LIMIT = 200
DEFAULT_LIMIT = 20
MAX_BPS = 10000.0

_ISO = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$")
_STRICT = ConfigDict(extra="forbid")


class CostThreshold(BaseModel):
    """`metric op versus`: the order's metric is above (gt) or below (lt) the median of the account's measured orders that match the other
    filters (versus "median", no value) or a fixed number of bps (versus "fixed_bps", value required)."""
    model_config = _STRICT
    metric: Literal["total_bps", "execution_bps", "fees_bps"]
    op: Literal["gt", "lt"]
    versus: Literal["median", "fixed_bps"]
    value: Optional[float] = Field(default=None, ge=-MAX_BPS, le=MAX_BPS, allow_inf_nan=False)

    @field_validator("value", mode="before")
    @classmethod
    def _number(cls, v: Any) -> Any:
        if isinstance(v, bool) or (v is not None and not isinstance(v, (int, float))):
            raise ValueError("bad_type")
        return v

    @model_validator(mode="after")
    def _consistent(self) -> "CostThreshold":
        if (self.versus == "fixed_bps") != (self.value is not None):
            raise ValueError("bad_threshold")
        if self.metric == "fees_bps" and self.value is not None and self.value < 0:
            raise ValueError("bad_threshold")                  # a fee threshold below zero is meaningless
        return self


def _utc(v: Any) -> Any:
    if not isinstance(v, str) or not _ISO.match(v):
        raise ValueError("bad_format")
    d = dt.datetime.fromisoformat(v.replace("Z", "+00:00"))
    return d.astimezone(dt.timezone.utc)


def _z(d: dt.datetime) -> str:
    return d.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")


class TimeWindow(BaseModel):
    """Orders created from `from` to `to`, both inclusive."""
    model_config = _STRICT
    from_: dt.datetime = Field(alias="from")
    to: dt.datetime

    @field_validator("from_", "to", mode="before")
    @classmethod
    def _parse(cls, v: Any) -> Any:
        return _utc(v)

    @field_serializer("from_", "to")
    def _ser(self, d: dt.datetime) -> str:
        return _z(d)

    @model_validator(mode="after")
    def _ordered(self) -> "TimeWindow":
        if self.from_ > self.to:
            raise ValueError("window_inverted")
        return self


class SortSpec(BaseModel):
    model_config = _STRICT
    by: Literal["total_bps", "cost_usd", "notional", "time"]
    direction: Literal["asc", "desc"]


class QueryPlan(BaseModel):
    model_config = _STRICT
    symbol: Optional[Annotated[str, StringConstraints(pattern=r"^[A-Z0-9]{2,20}$", strict=True)]] = None
    side: Optional[Literal["BUY", "SELL"]] = None
    order_type: Optional[Literal["MARKET", "LIMIT", "STOP_LOSS", "STOP_LOSS_LIMIT", "TAKE_PROFIT", "TAKE_PROFIT_LIMIT", "LIMIT_MAKER"]] = None
    status: Optional[Literal["NEW", "PENDING_NEW", "PARTIALLY_FILLED", "FILLED", "CANCELED", "PENDING_CANCEL", "REJECTED", "EXPIRED",
                             "EXPIRED_IN_MATCH"]] = None
    size_bucket: Optional[Literal["lt1k", "1k-10k", "10k-100k", "ge100k"]] = None
    utc_hour_from: Optional[StrictInt] = Field(default=None, ge=0, le=23)
    utc_hour_to: Optional[StrictInt] = Field(default=None, ge=0, le=23)
    cost: Optional[CostThreshold] = None
    window: Optional[TimeWindow] = None
    sort: Optional[SortSpec] = None
    limit: StrictInt = Field(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT)

    @model_validator(mode="after")
    def _hours(self) -> "QueryPlan":
        a, b = self.utc_hour_from, self.utc_hour_to
        if (a is None) != (b is None):
            raise ValueError("hours_incomplete")
        if a is not None and a > b:
            raise ValueError("hours_order")                    # a wrap (22 to 5) is not expressible
        return self


class Refusal(BaseModel):
    model_config = _STRICT
    refuse: Literal[True]
    reason: Literal["field_not_available", "forward_looking", "advice", "not_about_orders", "not_expressible"]


_PLAN_KEYS = frozenset(QueryPlan.model_fields)
_REPLY_KEYS = _PLAN_KEYS | {"refuse", "reason"}


def parse_model_reply(payload: Any) -> QueryPlan | Refusal:
    """A plan or a refusal; anything else raises (pydantic ValidationError, or ValueError for a non-object).

    A field the schema names that holds null is read as absent. Beside `refuse: true` the plan fields are ignored, whatever they hold. A key
    the schema does not name is an error in both forms, null or not."""
    if not isinstance(payload, dict):
        raise ValueError("not_an_object")
    body = {k: v for k, v in payload.items() if not (v is None and k in _REPLY_KEYS)}
    flag = body.get("refuse")
    if flag is True:
        return Refusal.model_validate({k: v for k, v in body.items() if k not in _PLAN_KEYS})
    if flag is False:
        body.pop("refuse")
    # any other value of `refuse`, and a `reason` beside a plan, stay in the body and fail as unknown fields
    return QueryPlan.model_validate(body)
