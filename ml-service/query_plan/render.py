"""The plan in plain words and as editable chips, built from the validated plan only (F03). No model text, no number that is not in the plan
(the size-bucket label is a fixed text chosen by the bucket name the plan holds)."""
from __future__ import annotations

import datetime as dt

from query_plan.schema import QueryPlan

_TYPE_WORDS = {"MARKET": "market", "LIMIT": "limit", "STOP_LOSS": "stop-loss", "STOP_LOSS_LIMIT": "stop-loss limit", "TAKE_PROFIT": "take-profit",
               "TAKE_PROFIT_LIMIT": "take-profit limit", "LIMIT_MAKER": "limit-maker"}
_BUCKET_WORDS = {"lt1k": "under 1,000 USD", "1k-10k": "1,000 to under 10,000 USD", "10k-100k": "10,000 to under 100,000 USD", "ge100k": "100,000 USD or more"}
_METRIC_WORDS = {"total_bps": "total cost", "execution_bps": "execution cost", "fees_bps": "fee cost"}
_SORT_WORDS = {("total_bps", "desc"): "costliest first", ("total_bps", "asc"): "cheapest first",
               ("cost_usd", "desc"): "largest cost in USD first", ("cost_usd", "asc"): "smallest cost in USD first",
               ("notional", "desc"): "largest notional first", ("notional", "asc"): "smallest notional first",
               ("time", "desc"): "newest first", ("time", "asc"): "oldest first"}


def _stamp(d: dt.datetime) -> str:
    return d.astimezone(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _bps(v: float) -> str:
    return f"{v:g}"


def _cost_words(plan: QueryPlan) -> str:
    c = plan.cost
    word = "above" if c.op == "gt" else "below"
    target = "the median" if c.versus == "median" else f"{_bps(c.value)} bps"
    return f"{_METRIC_WORDS[c.metric]} {word} {target}"


def _sort_words(plan: QueryPlan) -> str:
    return _SORT_WORDS[(plan.sort.by, plan.sort.direction)] if plan.sort else "newest first"


def plan_in_words(plan: QueryPlan) -> str:
    subject = " ".join(w for w in ((plan.side or "").lower(), _TYPE_WORDS.get(plan.order_type or "", ""), "orders") if w)
    subject = subject[0].upper() + subject[1:]
    if plan.symbol:
        subject += f" on {plan.symbol}"
    hours = None
    if plan.utc_hour_from is not None:
        a, b = plan.utc_hour_from, plan.utc_hour_to
        hours = f"UTC hour {a}" if a == b else f"UTC hours {a} to {b}"
    if hours and not plan.symbol:
        subject += f" in {hours}"                          # "Orders in UTC hour 9": with no symbol the hours read as part of the subject
        hours = None
    parts = [subject]
    if plan.status:
        parts.append(f"status {plan.status.lower().replace('_', ' ')}")
    if plan.size_bucket:
        parts.append(f"notional {_BUCKET_WORDS[plan.size_bucket]}")
    if hours:
        parts.append(hours)
    if plan.window:
        parts.append(f"created from {_stamp(plan.window.from_)} to {_stamp(plan.window.to)}")
    if plan.cost:
        parts.append("with " + ("an " if plan.cost.metric == "execution_bps" else "a ") + _cost_words(plan))
    parts.append(_sort_words(plan))
    parts.append(f"at most {plan.limit}")
    return ", ".join(parts) + "."


def chips(plan: QueryPlan) -> list[dict]:
    out: list[dict] = []

    def add(id_: str, label: str, field: str, value) -> None:
        out.append({"id": id_, "label": label, "field": field, "value": value})

    if plan.symbol:
        add("symbol", f"Symbol: {plan.symbol}", "symbol", plan.symbol)
    if plan.side:
        add("side", f"Side: {plan.side}", "side", plan.side)
    if plan.order_type:
        add("order_type", f"Order type: {plan.order_type}", "order_type", plan.order_type)
    if plan.status:
        add("status", f"Status: {plan.status}", "status", plan.status)
    if plan.size_bucket:
        add("size_bucket", f"Notional: {_BUCKET_WORDS[plan.size_bucket]}", "size_bucket", plan.size_bucket)
    if plan.utc_hour_from is not None:
        add("hours", f"UTC hours: {plan.utc_hour_from} to {plan.utc_hour_to}", "utc_hours", {"from": plan.utc_hour_from, "to": plan.utc_hour_to})
    if plan.window:
        w = plan.model_dump(mode="json", by_alias=True)["window"]
        add("window", f"Created: {_stamp(plan.window.from_)} to {_stamp(plan.window.to)}", "window", {"from": w["from"], "to": w["to"]})
    if plan.cost:
        label = _cost_words(plan)
        add("cost", label[0].upper() + label[1:], "cost", plan.cost.model_dump(mode="json", exclude_none=True))
    if plan.sort:
        add("sort", f"Sort: {_sort_words(plan)}", "sort", plan.sort.model_dump(mode="json"))
    add("limit", f"At most {plan.limit}", "limit", plan.limit)
    return out
