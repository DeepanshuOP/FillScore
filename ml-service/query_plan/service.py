"""The service around F03: who may ask, the budget, the validator between the model and the executor, and where rows are read from.

Flow: clean the question -> refuse advice and prediction by rule (no model call, no budget) -> check demo data exists -> ONE model call (one unit
of the shared allowance, taken lazily by rag.service.BudgetedLLM) -> validate the reply -> only a valid plan is executed over rows read AFTER the
model answered. An invalid plan is never executed; a refusal reply is passed through with the fields that exist.

Rows: a demo account (the three ids of config.demo_users) reads the committed files ml-service/demo_v2/out/<id>/orders.json and
order_measurements.json (read only); any other account reads its own `orders` and `order_measurements` documents from Mongo (read only,
filtered by the account id of the verified token, at most 5,000 of each, newest orders first).
"""
from __future__ import annotations

import datetime as dt
import json
import os
from pathlib import Path

from agents.ask import clean_question
from config.demo_users import VALID_DEMO_USERS
from config.versions import QUERY_PLAN_PROMPT_VERSION, QUERY_PLAN_RULES_VERSION
from query_plan.executor import execute
from query_plan.planner import plan_question
from query_plan.render import chips, plan_in_words
from query_plan.rows import join_rows
from query_plan.schema import FIELD_NAMES
from query_plan.validator import validate, validate_reply
from rag.refusal import refusal_kind
from rag.service import BudgetedLLM

DEMO_DIR = Path(__file__).resolve().parents[1] / "demo_v2" / "out"
LOAD_LIMIT = 5000
_ORDER_FIELDS = {"_id": 0, "orderId": 1, "symbol": 1, "side": 1, "type": 1, "status": 1, "createdAt": 1}
_MEASURE_FIELDS = {"_id": 0, "orderId": 1, "symbol": 1, "unmeasuredReason": 1, "shortfall.totalBps": 1, "shortfall.executionBps": 1,
                   "shortfall.feesBps": 1, "shortfall.intendedNotional": 1, "shortfall.totalReason": 1}


def _router():
    from agents import llm_router

    return llm_router.get_default_router()


async def _load_real_rows(account_id: str) -> list[dict]:
    from agents.metrics.loader import _get_mongo_client

    client = _get_mongo_client()
    try:
        db = client[os.getenv("MONGO_DB_NAME", "fillscore")]
        orders = await db["orders"].find({"accountId": account_id}, _ORDER_FIELDS).sort("createdAt", -1).to_list(LOAD_LIMIT)
        ms = await db["order_measurements"].find({"accountId": account_id}, _MEASURE_FIELDS).to_list(LOAD_LIMIT)
        return join_rows(orders, ms)
    finally:
        client.close()


def _demo_files(account_id: str) -> tuple[Path, Path]:
    d = DEMO_DIR / account_id
    return d / "orders.json", d / "order_measurements.json"


def _load_demo_rows(account_id: str) -> list[dict]:
    o, m = _demo_files(account_id)
    return join_rows(json.loads(o.read_text()), json.loads(m.read_text()))


def _out(provenance: str, **kw) -> dict:
    base = {"mode": "query_plan", "plan": None, "refused": False, "invalid": False, "reason": None, "inWords": None, "chips": [], "result": None,
            "availableFields": None, "n_calls": 0, "provenance": provenance,
            "versions": {"queryPlanPromptVersion": QUERY_PLAN_PROMPT_VERSION, "queryPlanRulesVersion": QUERY_PLAN_RULES_VERSION}}
    return {**base, **kw}


async def plan_and_run(account_id: str, question: str, llm=None, now: dt.datetime | None = None, telemetry: list | None = None) -> dict:
    now = now or dt.datetime.now(dt.timezone.utc)
    is_demo = account_id in VALID_DEMO_USERS
    prov = "synthetic-demo" if is_demo else "real-user"
    q = clean_question(question)
    if not q:
        return _out(prov, refused=True, reason="empty_question", availableFields=list(FIELD_NAMES))
    kind = refusal_kind(q)
    if kind:
        return _out(prov, refused=True, reason="advice" if kind == "advice" else "forward_looking", availableFields=list(FIELD_NAMES))
    if is_demo and not all(p.exists() for p in _demo_files(account_id)):
        return _out(prov, reason="demo_data_not_available")

    model = llm or BudgetedLLM(_router, account_id)
    reply = await plan_question(q, model, now, telemetry)
    verdict, plan, reason = validate_reply(reply, now)
    if verdict == "refusal":
        return _out(prov, refused=True, reason=reason, availableFields=list(FIELD_NAMES), n_calls=1)
    if verdict == "invalid":
        return _out(prov, invalid=True, reason=reason, availableFields=list(FIELD_NAMES), n_calls=1)

    return await _run(account_id, plan, now, n_calls=1)


async def _run(account_id: str, plan, now: dt.datetime, n_calls: int) -> dict:
    is_demo = account_id in VALID_DEMO_USERS
    rows = _load_demo_rows(account_id) if is_demo else await _load_real_rows(account_id)
    return _out("synthetic-demo" if is_demo else "real-user", reason="ok", plan=plan.model_dump(mode="json", by_alias=True, exclude_none=True),
                inWords=plan_in_words(plan), chips=chips(plan), result=execute(plan, rows, now), n_calls=n_calls)


async def run_edited_plan(account_id: str, payload, now: dt.datetime | None = None) -> dict:
    """The UI edited the chips and sends the plan back: the same validator (as a plan, never a refusal), executor and renderer, with no model
    call and no budget unit. Rows are read for the account of the token only."""
    now = now or dt.datetime.now(dt.timezone.utc)
    is_demo = account_id in VALID_DEMO_USERS
    prov = "synthetic-demo" if is_demo else "real-user"
    plan, reason = validate(payload, now)
    if plan is None:
        return _out(prov, invalid=True, reason=reason, availableFields=list(FIELD_NAMES))
    if is_demo and not all(p.exists() for p in _demo_files(account_id)):
        return _out(prov, reason="demo_data_not_available")
    return await _run(account_id, plan, now, n_calls=0)
