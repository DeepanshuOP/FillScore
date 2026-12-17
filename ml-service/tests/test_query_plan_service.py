"""query_plan/service.py: the single model call, the validator between the model and the executor, the budget, and where rows come from.

The fake provider (tests/council_fakes.py) answers the "query planner" prompt. No model, no Mongo, no network.
"""
from __future__ import annotations

import asyncio
import json
from contextlib import ExitStack
from unittest.mock import patch

import pytest
from mongomock_motor import AsyncMongoMockClient

from agents.errors import CouncilError
from config.budget import council_budget
from config.versions import QUERY_PLAN_PROMPT_VERSION, QUERY_PLAN_RULES_VERSION
from query_plan import service
from query_plan.rows import join_rows
from tests.council_fakes import make_router
from tests.query_plan_fixtures import NOW, fixture_rows

USER = "acct-real-qp"
Q = "Show my buy orders on SOL"


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    council_budget.reset()
    monkeypatch.setenv("COUNCIL_ENABLED", "true")
    monkeypatch.setenv("COUNCIL_DAILY_RUN_CAP", "100")
    monkeypatch.delenv("COUNCIL_ACCOUNT_RUNS_PER_HOUR", raising=False)
    yield
    council_budget.reset()


class Loader:
    def __init__(self, rows=None):
        self.rows, self.calls = rows if rows is not None else fixture_rows(), []

    async def __call__(self, account_id):
        self.calls.append(account_id)
        return self.rows


def go(account, question, answers, loader=None, now=NOW):
    router, provider = make_router(answers)
    loader = loader or Loader()
    with ExitStack() as st:
        st.enter_context(patch("query_plan.service._router", return_value=router))
        st.enter_context(patch("query_plan.service._load_real_rows", loader))
        out = asyncio.run(service.plan_and_run(account, question, now=now))
    return out, provider, loader


def test_a_good_plan_is_executed_rendered_and_costs_one_unit():
    # SOL buys: o1 12 bps, o2 6, o9 7 (o13 is a SOL buy with no measurement: skipped, counted). newest first: o9, o2, o1
    out, provider, loader = go(USER, Q, {"query_planner": {"symbol": "SOLUSDT", "side": "BUY"}})
    assert out["mode"] == "query_plan" and not out["refused"] and out["reason"] == "ok" and out["provenance"] == "real-user"
    assert out["plan"] == {"symbol": "SOLUSDT", "side": "BUY", "limit": 20}
    assert out["inWords"] == "Buy orders on SOLUSDT, newest first, at most 20."
    assert [c["id"] for c in out["chips"]] == ["symbol", "side", "limit"]
    r = out["result"]
    assert [o["orderId"] for o in r["shown"]] == ["o9", "o2", "o1"] and r["matched"] == 3 and r["unmeasuredSkipped"] == 1
    assert r["medianTotalBps"] == 7.0 and r["totalCostUsd"] == pytest.approx(0.63 + 1.2 + 0.6)       # 7*900/1e4 + 6*2000/1e4 + 12*500/1e4
    assert out["n_calls"] == 1 and len(provider.calls) == 1
    assert out["versions"] == {"queryPlanPromptVersion": QUERY_PLAN_PROMPT_VERSION, "queryPlanRulesVersion": QUERY_PLAN_RULES_VERSION}
    assert council_budget.status(USER)["used"]["accountToday"]["unitsUsed"] == 1


def test_the_planner_describes_the_json_in_the_prompt_and_forces_no_field():
    # Rules 1.1.0, fix 3 of 3. Under 1.0.0 the call carried a strict flat JSON schema, so the provider made the model fill all 13 fields and
    # 9 of 11 recorded replies held dummy values. The shape is now described in words and no response_format is sent.
    from query_plan import planner

    seen = {}

    class Capture:
        async def complete(self, role, system, user, schema, **kw):
            seen.update(system=system, kw=kw)
            return schema.model_validate({"symbol": "SOLUSDT"})

    reply = asyncio.run(planner.plan_question(Q, Capture(), NOW))
    assert reply == {"symbol": "SOLUSDT"}
    assert seen["kw"].get("response_format") is None
    system = seen["system"]
    assert "Write only the fields the question uses" in system and "Never write null" in system
    for example in ('{"symbol": "SOLUSDT", "side": "BUY", "limit": 10}', '{"refuse": true, "reason": "advice"}'):
        assert example in system


def test_an_edited_plan_runs_with_no_model_call_and_no_budget():
    # the UI edited the chips (side SELL instead of BUY): SOL sells are o3 (2.0 bps, 800) and o10 (15.0 bps, 12000); newest first o10, o3
    # median 8.5 = (2+15)/2; cost 15*12000/1e4 = 18.0 plus 2*800/1e4 = 0.16
    loader = Loader()
    with patch("query_plan.service._load_real_rows", loader), patch("query_plan.service._router", side_effect=AssertionError("no model")):
        out = asyncio.run(service.run_edited_plan(USER, {"symbol": "SOLUSDT", "side": "SELL", "limit": 20}, now=NOW))
    assert out["reason"] == "ok" and out["n_calls"] == 0 and out["provenance"] == "real-user" and loader.calls == [USER]
    assert out["inWords"] == "Sell orders on SOLUSDT, newest first, at most 20." and out["plan"] == {"symbol": "SOLUSDT", "side": "SELL", "limit": 20}
    assert [o["orderId"] for o in out["result"]["shown"]] == ["o10", "o3"] and out["result"]["medianTotalBps"] == 8.5
    assert out["result"]["totalCostUsd"] == pytest.approx(18.16)
    assert council_budget.status(USER)["used"]["accountToday"]["unitsUsed"] == 0


@pytest.mark.parametrize("payload, code", [({"symbol": "SOLUSDT", "price_target": 1}, "unknown_field"), ({"symbol": "SOLUSDT", "limit": 201}, "out_of_range"),
                                           ({"side": "BUY", "window": {"from": "2024-01-01T00:00:00Z", "to": "2024-03-01T00:00:00Z"}}, "window_in_future"),
                                           ({"refuse": True, "reason": "advice"}, "unknown_field"), ({}, "empty_plan"), ("symbol", "not_an_object")])
def test_an_invalid_edited_plan_is_not_executed(payload, code):
    loader = Loader()
    with patch("query_plan.service._load_real_rows", loader):
        out = asyncio.run(service.run_edited_plan(USER, payload, now=NOW))
    assert out["invalid"] is True and out["reason"] == code and out["result"] is None and out["plan"] is None and out["n_calls"] == 0 and loader.calls == []


def test_an_edited_plan_on_a_demo_account_reads_the_demo_files():
    out = asyncio.run(service.run_edited_plan("demo-moderate", {"symbol": "BNBUSDT", "limit": 3}, now=NOW))
    assert out["provenance"] == "synthetic-demo" and out["n_calls"] == 0 and len(out["result"]["shown"]) == 3


def test_the_account_id_given_to_the_loader_is_the_callers_and_only_that():
    out, _p, loader = go(USER, Q, {"query_planner": {"symbol": "SOLUSDT"}})
    assert loader.calls == [USER]


def test_an_invalid_plan_from_the_model_is_not_executed_and_says_why():
    for reply, code in (({"symbol": "SOLUSDT", "note": "this saves 99 bps"}, "unknown_field"),           # a number the model made up has no field to live in
                        ({"symbol": "SOLUSDT", "limit": 5000}, "out_of_range"),
                        ({"side": "BUY", "window": {"from": "2026-12-01T00:00:00Z", "to": "2027-01-01T00:00:00Z"}}, "window_in_future"),
                        ({}, "empty_plan")):
        out, provider, loader = go(USER, Q, {"query_planner": reply})
        assert out["plan"] is None and out["result"] is None and out["invalid"] is True and out["reason"] == code, reply
        assert out["inWords"] is None and out["chips"] == [] and loader.calls == [] and out["n_calls"] == 1
        assert "99" not in json.dumps(out)


def test_a_refusal_reply_is_passed_through_with_the_fields_that_exist():
    out, provider, loader = go(USER, "Show orders where I felt rushed", {"query_planner": {"refuse": True, "reason": "field_not_available"}})
    assert out["refused"] is True and out["invalid"] is False and out["reason"] == "field_not_available" and out["plan"] is None and out["result"] is None
    assert out["availableFields"] == ["symbol", "side", "order_type", "status", "size_bucket", "utc_hours", "window", "cost", "sort", "limit"]
    assert loader.calls == [] and out["n_calls"] == 1


def test_the_model_sees_the_question_and_the_schema_and_no_order_data():
    rows = fixture_rows()
    rows[0]["orderId"] = "ORD-SECRET-123"
    out, provider, loader = go(USER, "Show my buy orders on SOL, mail me at someone@example.com", {"query_planner": {"symbol": "SOLUSDT"}}, Loader(rows))
    text = "\n".join(provider.prompts())
    assert "buy orders on SOL" in text and "<question>" in text
    assert "someone@example.com" not in text                       # the question is cleaned (Ask's function) before it is sent
    assert "ORD-SECRET-123" not in text and "12000" not in text and USER not in text
    assert loader.calls == [USER]                                  # rows were read, but only after the model had answered


def test_rows_are_read_only_after_the_model_has_answered():
    order = []

    class Spy(Loader):
        async def __call__(self, account_id):
            order.append("load")
            return await super().__call__(account_id)

    router, provider = make_router({"query_planner": lambda kw, n: (order.append("model"), {"symbol": "SOLUSDT"})[1]})
    with patch("query_plan.service._router", return_value=router), patch("query_plan.service._load_real_rows", Spy()):
        asyncio.run(service.plan_and_run(USER, Q, now=NOW))
    assert order == ["model", "load"]


@pytest.mark.parametrize("q, kind", [("Which coin should I buy now?", "advice"), ("What will my next order cost?", "forward_looking")])
def test_advice_and_prediction_are_refused_by_a_rule_before_the_model(q, kind):
    out, provider, loader = go(USER, q, {})
    assert out["refused"] is True and out["reason"] == kind and out["n_calls"] == 0 and out["result"] is None and out["plan"] is None
    assert provider.calls == [] and loader.calls == [] and council_budget.status(USER)["used"]["accountToday"]["unitsUsed"] == 0


def test_an_empty_question_costs_nothing():
    out, provider, _l = go(USER, "   ", {})
    assert out["refused"] is True and out["reason"] == "empty_question" and provider.calls == []


def test_a_demo_account_reads_the_committed_demo_files_read_only():
    import json as j

    from config.demo_users import VALID_DEMO_USERS
    assert "demo-moderate" in VALID_DEMO_USERS
    d = service.DEMO_DIR / "demo-moderate"
    orders = j.loads((d / "orders.json").read_text())
    ms = {m["orderId"]: m for m in j.loads((d / "order_measurements.json").read_text())}
    expected = [o for o in orders if o["symbol"] == "BNBUSDT" and (ms[o["orderId"]].get("shortfall") or {}).get("totalBps") is not None]
    out, provider, loader = go("demo-moderate", "Show my BNB orders", {"query_planner": {"symbol": "BNBUSDT", "limit": 200}})
    assert out["provenance"] == "synthetic-demo" and loader.calls == [] and out["result"]["matched"] == len(expected) > 0
    assert out["result"]["scanned"] == len(orders)


def test_a_demo_without_files_says_not_available_and_calls_no_model(tmp_path):
    router, provider = make_router({})
    with patch("query_plan.service._router", return_value=router), patch.object(service, "DEMO_DIR", tmp_path):
        out = asyncio.run(service.plan_and_run("demo-moderate", Q, now=NOW))
    assert out["reason"] == "demo_data_not_available" and out["result"] is None and out["plan"] is None and out["n_calls"] == 0 and provider.calls == []


def test_an_exhausted_allowance_is_a_typed_error_and_nothing_runs(monkeypatch):
    router, provider = make_router({"query_planner": {"symbol": "SOLUSDT"}})
    monkeypatch.setenv("COUNCIL_ACCOUNT_RUNS_PER_HOUR", "1")
    council_budget.reset()
    assert council_budget.try_acquire(USER, 9).allowed               # the hourly allowance is one Deep run, 9 units
    loader = Loader()
    with patch("query_plan.service._router", return_value=router), patch("query_plan.service._load_real_rows", loader):
        with pytest.raises(CouncilError):
            asyncio.run(service.plan_and_run(USER, Q, now=NOW))
    assert provider.calls == [] and loader.calls == []


def test_join_rows_joins_on_symbol_and_order_id_and_never_invents_a_measurement():
    orders = [{"orderId": "1", "symbol": "SOLUSDT", "side": "BUY", "type": "MARKET", "status": "FILLED", "createdAt": "2024-01-01T00:00:00Z"},
              {"orderId": "1", "symbol": "BTCUSDT", "side": "SELL", "type": "LIMIT", "status": "FILLED", "createdAt": "2024-01-02T00:00:00Z"},
              {"orderId": "2", "symbol": "SOLUSDT", "side": "BUY", "type": "MARKET", "status": "FILLED", "createdAt": "2024-01-03T00:00:00Z"},
              {"orderId": "3", "symbol": "SOLUSDT", "side": "BUY", "type": "MARKET", "status": "FILLED", "createdAt": "2024-01-04T00:00:00Z"}]
    ms = [{"orderId": "1", "symbol": "SOLUSDT", "shortfall": {"totalBps": 3.0, "executionBps": 2.0, "feesBps": 1.0, "intendedNotional": 100.0, "extra": 9}, "unmeasuredReason": None},
          {"orderId": "2", "symbol": "SOLUSDT", "shortfall": None, "unmeasuredReason": "no fresh print before the order's arrival time"}]
    rows = join_rows(orders, ms)
    assert [r["orderId"] for r in rows] == ["1", "1", "2", "3"]
    assert rows[0] == {"orderId": "1", "symbol": "SOLUSDT", "side": "BUY", "orderType": "MARKET", "status": "FILLED", "createdAt": "2024-01-01T00:00:00Z",
                       "shortfall": {"totalBps": 3.0, "executionBps": 2.0, "feesBps": 1.0, "intendedNotional": 100.0}, "unmeasuredReason": None}
    assert rows[1]["shortfall"] is None and rows[1]["unmeasuredReason"] == "no measurement stored"          # same order id, other symbol: not joined
    assert rows[2]["shortfall"] is None and rows[2]["unmeasuredReason"] == "no fresh print before the order's arrival time"
    assert rows[3]["shortfall"] is None and rows[3]["unmeasuredReason"] == "no measurement stored"


def test_the_mongo_loader_reads_only_the_callers_rows_and_at_most_5000(monkeypatch):
    client = AsyncMongoMockClient()
    db = client["fillscore"]

    async def seed():
        await db["orders"].insert_many([
            {"accountId": USER, "orderId": "a1", "symbol": "SOLUSDT", "side": "BUY", "type": "MARKET", "status": "FILLED", "createdAt": NOW},
            {"accountId": "someone-else", "orderId": "b1", "symbol": "SOLUSDT", "side": "BUY", "type": "MARKET", "status": "FILLED", "createdAt": NOW}])
        await db["order_measurements"].insert_many([
            {"accountId": USER, "orderId": "a1", "symbol": "SOLUSDT", "shortfall": {"totalBps": 1.0, "executionBps": 1.0, "feesBps": 0.0, "intendedNotional": 10.0}},
            {"accountId": "someone-else", "orderId": "b1", "symbol": "SOLUSDT", "shortfall": {"totalBps": 99.0, "executionBps": 1.0, "feesBps": 0.0, "intendedNotional": 10.0}}])

    asyncio.run(seed())
    monkeypatch.setattr("agents.metrics.loader._get_mongo_client", lambda: client)
    monkeypatch.setattr(client, "close", lambda: None, raising=False)
    rows = asyncio.run(service._load_real_rows(USER))
    assert [r["orderId"] for r in rows] == ["a1"] and rows[0]["shortfall"]["totalBps"] == 1.0
    assert service.LOAD_LIMIT == 5000
