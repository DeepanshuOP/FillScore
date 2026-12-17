"""POST /ml/query/plan (F03): a signed-in account reads its own rows, a demo id reads the committed demo files, advice is refused before any
model call, an invalid plan is not executed, a body userId that is not a demo id is 403, no identity is 401."""
from __future__ import annotations

import time
from contextlib import ExitStack
from unittest.mock import patch

import jwt
import pytest
from fastapi.testclient import TestClient

import main
from config.budget import council_budget
from tests.council_fakes import make_router
from tests.query_plan_fixtures import fixture_rows

client = TestClient(main.app)
USER = "acct-real-qp-http"
Q = "Market orders on SOL that cost more than the median"
PLAN = {"symbol": "SOLUSDT", "order_type": "MARKET", "cost": {"metric": "total_bps", "op": "gt", "versus": "median"}}


def _h(user=USER):
    return {"Authorization": "Bearer " + jwt.encode({"exp": int(time.time()) + 300, "userId": user, "typ": "access"}, main.JWT_ACCESS_SECRET, algorithm="HS256")}


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    council_budget.reset()
    monkeypatch.setenv("COUNCIL_ENABLED", "true")
    monkeypatch.setenv("COUNCIL_DAILY_RUN_CAP", "100")
    monkeypatch.delenv("COUNCIL_ACCOUNT_RUNS_PER_HOUR", raising=False)
    yield
    council_budget.reset()


def _patched(router, calls):
    async def load(account_id):
        calls.append(account_id)
        return fixture_rows()

    st = ExitStack()
    st.enter_context(patch("query_plan.service._router", return_value=router))
    st.enter_context(patch("query_plan.service._load_real_rows", load))
    # the fixture is dated January 2024: plan_and_run reads the real clock, which is later, so a window in the fixture is not "future"
    return st


def test_a_signed_in_account_gets_its_plan_in_words_chips_and_code_computed_results():
    router, provider = make_router({"query_planner": PLAN})
    calls: list[str] = []
    with _patched(router, calls):
        res = client.post("/ml/query/plan", json={"question": Q}, headers=_h())
    b = res.json()
    # SOL MARKET measured: o1 12, o2 6, o9 7, o10 15 -> median (7+12)/2 = 9.5; above 9.5: o1 12, o10 15 (newest first: o10, o1)
    assert res.status_code == 200 and calls == [USER] and b["provenance"] == "real-user" and b["n_calls"] == 1
    assert b["inWords"] == "Market orders on SOLUSDT, with a total cost above the median, newest first, at most 20."
    assert [o["orderId"] for o in b["result"]["shown"]] == ["o10", "o1"] and b["result"]["thresholdMedianBps"] == 9.5
    assert b["chips"][0] == {"id": "symbol", "label": "Symbol: SOLUSDT", "field": "symbol", "value": "SOLUSDT"}
    assert council_budget.status(USER)["used"]["accountToday"]["unitsUsed"] == 1


def test_advice_is_refused_before_any_model_call():
    router, provider = make_router({})
    calls: list[str] = []
    with _patched(router, calls):
        res = client.post("/ml/query/plan", json={"question": "Which coin should I buy now?"}, headers=_h())
    b = res.json()
    assert res.status_code == 200 and b["refused"] and b["reason"] == "advice" and b["result"] is None and b["n_calls"] == 0
    assert provider.calls == [] and calls == []


def test_an_invalid_plan_from_the_model_is_not_executed():
    router, provider = make_router({"query_planner": {"symbol": "SOLUSDT", "limit": 201}})
    calls: list[str] = []
    with _patched(router, calls):
        res = client.post("/ml/query/plan", json={"question": Q}, headers=_h())
    b = res.json()
    assert res.status_code == 200 and b["invalid"] is True and b["reason"] == "out_of_range" and b["result"] is None and b["plan"] is None and calls == []


def test_a_demo_id_in_the_body_reads_demo_data_read_only():
    router, provider = make_router({"query_planner": {"symbol": "BNBUSDT", "limit": 5}})
    calls: list[str] = []
    with _patched(router, calls):
        res = client.post("/ml/query/plan", json={"question": "Show my BNB orders", "userId": "demo-moderate"})
    b = res.json()
    assert res.status_code == 200 and b["provenance"] == "synthetic-demo" and calls == [] and len(b["result"]["shown"]) == 5


def test_an_edited_plan_runs_without_a_model_call_or_a_budget_unit():
    router, provider = make_router({})
    calls: list[str] = []
    with _patched(router, calls):
        res = client.post("/ml/query/plan", json={"plan": {"symbol": "SOLUSDT", "side": "SELL"}}, headers=_h())
    b = res.json()
    # SOL sells o10 (15 bps) and o3 (2 bps), newest first
    assert res.status_code == 200 and b["n_calls"] == 0 and provider.calls == [] and calls == [USER]
    assert [o["orderId"] for o in b["result"]["shown"]] == ["o10", "o3"] and b["inWords"] == "Sell orders on SOLUSDT, newest first, at most 20."
    assert council_budget.status(USER)["used"]["accountToday"]["unitsUsed"] == 0


def test_an_invalid_edited_plan_is_not_executed():
    router, provider = make_router({})
    calls: list[str] = []
    with _patched(router, calls):
        res = client.post("/ml/query/plan", json={"plan": {"symbol": "SOLUSDT", "limit": 500}}, headers=_h())
    b = res.json()
    assert res.status_code == 200 and b["invalid"] is True and b["reason"] == "out_of_range" and b["result"] is None and calls == [] and provider.calls == []


def test_both_a_question_and_a_plan_or_neither_is_422():
    assert client.post("/ml/query/plan", json={"question": Q, "plan": {"symbol": "SOLUSDT"}}, headers=_h()).status_code == 422
    assert client.post("/ml/query/plan", json={}, headers=_h()).status_code == 422
    assert client.post("/ml/query/plan", json={"plan": "SOLUSDT"}, headers=_h()).status_code == 422          # the plan must be an object


def test_an_edited_plan_still_needs_an_identity():
    assert client.post("/ml/query/plan", json={"plan": {"symbol": "SOLUSDT"}}).status_code == 401
    assert client.post("/ml/query/plan", json={"plan": {"symbol": "SOLUSDT"}, "userId": USER}).status_code == 403


def test_no_identity_is_401_and_a_non_demo_user_id_in_the_body_is_403():
    assert client.post("/ml/query/plan", json={"question": Q}).status_code == 401
    assert client.post("/ml/query/plan", json={"question": Q, "userId": USER}).status_code == 403          # an account id is never read from the body
    assert client.post("/ml/query/plan", json={"question": "x" * 2001}, headers=_h()).status_code == 422


def test_an_exhausted_allowance_is_a_typed_http_error(monkeypatch):
    router, provider = make_router({"query_planner": PLAN})
    monkeypatch.setenv("COUNCIL_ACCOUNT_RUNS_PER_HOUR", "1")
    council_budget.reset()
    assert council_budget.try_acquire(USER, 9).allowed
    with _patched(router, []):
        res = client.post("/ml/query/plan", json={"question": Q}, headers=_h())
    assert res.status_code in (429, 503) and provider.calls == [] and "code" in res.json()["detail"]
