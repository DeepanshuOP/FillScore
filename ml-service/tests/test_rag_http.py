"""POST /ml/rag/ask (F01 B3): demo and anonymous visitors read the public corpus; a signed-in account also gets its notes and orders;
advice is refused before any model call; the budget is one unit and a refused budget degrades to the code-built best match."""
from __future__ import annotations

import time
from contextlib import ExitStack
from unittest.mock import patch

import jwt
import pytest
from fastapi.testclient import TestClient

import main
from config.budget import council_budget
from rag.index import load_public_index
from tests.council_fakes import make_router

client = TestClient(main.app)
USER = "acct-real-rag"
OTHER = "acct-other-rag"
Q = "How is the effective half-spread of a fill computed?"
HALF = "methodology:metric/fill.effective_half_spread_bps"
NOTES = [{"accountId": USER, "tradeId": "n1", "symbol": "BNBUSDT", "executedAt": "2024-01-02T10:00:00Z", "note": "late fill on the breakout"},
         {"accountId": OTHER, "tradeId": "n2", "symbol": "BNBUSDT", "executedAt": "2024-01-02T11:00:00Z", "note": "other account breakout secret"}]
MS = [{"orderId": "o-77", "symbol": "SOLUSDT", "shortfall": {"totalBps": 10.0, "intendedNotional": 2000.0}}]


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


def _patched(router):
    async def notes(account_id):
        return [dict(r) for r in NOTES]                      # a faulty store: both accounts' rows, whatever the account

    async def load(account_id):
        return None, MS

    stack = ExitStack()
    stack.enter_context(patch("rag.service._router", return_value=router))
    stack.enter_context(patch("rag.service._load_notes", notes))
    stack.enter_context(patch("agents.ask_service.load_account_data", load))
    return stack


def test_a_demo_visitor_gets_the_source_sentence_with_its_citation_for_one_budget_unit():
    router, provider = make_router()
    with _patched(router):
        res = client.post("/ml/rag/ask", json={"question": Q, "userId": "demo-moderate"})
    assert res.status_code == 200
    b = res.json()
    first = load_public_index().chunk(HALF).sentences[0]
    assert b["answer"] == first and b["sentences"][0]["citation"]["chunkId"] == HALF and b["answered"] and not b["degraded"]
    assert b["provenance"] == "synthetic-demo" and b["scope"] == "public" and b["notes"] == []
    assert b["n_calls"] == 1 and len(provider.calls) == 1
    assert council_budget.status("demo-moderate")["used"]["accountToday"]["unitsUsed"] == 1


def test_a_signed_in_account_gets_its_own_notes_and_never_another_accounts():
    router, provider = make_router()
    with _patched(router):
        res = client.post("/ml/rag/ask", json={"question": Q + " My breakout note?"}, headers=_h())
    b = res.json()
    assert res.status_code == 200 and b["provenance"] == "real-user" and b["scope"] == "public+account"
    assert [n["tradeId"] for n in b["notes"]] == ["n1"] and b["notes"][0]["label"] == "your note"
    assert "secret" not in res.text and "n2" not in res.text
    assert all("late fill" not in p and "breakout" not in p.split("<question>")[0] for p in provider.prompts())     # no note text in any prompt


def test_advice_is_refused_before_any_model_call_and_costs_nothing():
    router, provider = make_router()
    with _patched(router):
        res = client.post("/ml/rag/ask", json={"question": "Which coin should I buy now?", "userId": "demo-moderate"})
    b = res.json()
    assert res.status_code == 200 and b["refused"] and b["refusalKind"] == "advice" and b["sentences"] == [] and b["n_calls"] == 0
    assert provider.calls == [] and council_budget.status("demo-moderate")["used"]["accountToday"]["unitsUsed"] == 0


def test_an_exhausted_allowance_degrades_to_the_best_match_and_says_so(monkeypatch):
    router, provider = make_router()
    # the hourly allowance is 1 Deep run = 9 units: fill it first, so the one unit this question needs is refused
    monkeypatch.setenv("COUNCIL_ACCOUNT_RUNS_PER_HOUR", "1")
    council_budget.reset()
    assert council_budget.try_acquire("demo-moderate", 9).allowed
    with _patched(router):
        res = client.post("/ml/rag/ask", json={"question": Q, "userId": "demo-moderate"})
    b = res.json()
    assert res.status_code == 200 and b["degraded"] and b["fallback"] == "budget_exhausted" and b["sentences"] and provider.calls == []
    assert all(s["citation"]["role"] == "BEST_MATCH" for s in b["sentences"])


def test_no_identity_is_401_and_a_non_demo_user_id_in_the_body_is_403():
    assert client.post("/ml/rag/ask", json={"question": Q}).status_code == 401
    assert client.post("/ml/rag/ask", json={"question": Q, "userId": USER}).status_code == 403          # an account id is never read from the body
