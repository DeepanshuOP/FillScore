"""POST /internal/review (order of 2026-12-05, C1): the background full AI review. Service token only (typ "measure"), the account from
the token, never a demo account. It runs the same council_flow as the interactive endpoints and returns only the run id, so a job that
runs twice reuses the content-hash cache of council_flow (no second budget charge when the first attempt finished)."""
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import jwt
import pytest
from fastapi.testclient import TestClient

import main
from agents.errors import CouncilError
from agents.errors import DAILY_BUDGET_EXHAUSTED, NO_DATA

SERVICE_SECRET = "s" * 40


def tok(claims):
    return jwt.encode({"exp": int(time.time()) + 60, **claims}, SERVICE_SECRET, algorithm="HS256")


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("ML_SERVICE_TOKEN_SECRET", SERVICE_SECRET)
    monkeypatch.setattr(main, "council_enabled", lambda: True)
    return TestClient(main.app)


def post(c, token, body=None):
    return c.post("/internal/review", json=body or {"accountId": "acct-1", "symbol": "BTCUSDT"},
                  headers={"Authorization": f"Bearer {token}"} if token else {})


GOOD = {"typ": "measure", "accountId": "acct-1"}


def test_runs_the_council_for_the_token_account_and_returns_the_run_id(client):
    flow = AsyncMock(return_value=SimpleNamespace(run_id="run-42"))
    with patch("agents.council_service.council_flow", flow):
        r = post(client, tok(GOOD))
    assert r.status_code == 200
    assert r.json() == {"runId": "run-42", "mode": "deep"}
    flow.assert_awaited_once()
    assert flow.await_args.args[:2] == ("acct-1", "BTCUSDT") and flow.await_args.kwargs["mode"] == "deep"


def test_a_quick_result_dict_is_read_the_same_way(client):
    flow = AsyncMock(return_value={"mode": "quick", "run_id": "run-7"})
    with patch("agents.council_service.council_flow", flow):
        r = post(client, tok(GOOD), {"accountId": "acct-1", "symbol": "BTCUSDT", "mode": "quick"})
    assert r.json() == {"runId": "run-7", "mode": "quick"}


def test_no_token_wrong_type_other_account_and_demo_are_refused_and_nothing_runs(client):
    flow = AsyncMock()
    with patch("agents.council_service.council_flow", flow):
        assert post(client, None).status_code == 401
        assert post(client, tok({"typ": "access", "accountId": "acct-1"})).status_code == 401
        assert post(client, tok({"typ": "measure", "accountId": "acct-2"})).status_code == 403
        demo = post(client, tok({"typ": "measure", "accountId": "demo-moderate"}), {"accountId": "demo-moderate", "symbol": "BTCUSDT"})
        assert demo.status_code == 400
    flow.assert_not_called()


def test_a_refusal_keeps_its_code_and_status(client):
    for code, status in ((DAILY_BUDGET_EXHAUSTED, 429), (NO_DATA, 404)):
        flow = AsyncMock(side_effect=CouncilError(code))
        with patch("agents.council_service.council_flow", flow):
            r = post(client, tok(GOOD))
        assert r.status_code == status
        assert r.json()["detail"]["code"] == code


def test_council_off_is_503_and_runs_nothing(client, monkeypatch):
    monkeypatch.setattr(main, "council_enabled", lambda: False)
    flow = AsyncMock()
    with patch("agents.council_service.council_flow", flow):
        assert post(client, tok(GOOD)).status_code == 503
    flow.assert_not_called()
