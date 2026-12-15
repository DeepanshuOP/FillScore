"""F1 (order of 2026-12-07): a background AI review job is charged to the Council budget ONCE per job, not once per attempt.

The backend's job queue retries a failed review (backoff 30 s, 60 s; at most 3 attempts) and sends the job id as `chargeKey` on every
attempt. The ml-service charges a key once per account: an attempt that fails after the budget was taken does not make the next attempt
pay again. Hand count: one Deep audit = DEEP_UNITS = 9 units. Three attempts of one job (fail, fail, succeed) = 9 units, not 3 x 9 = 27.
A second job (another key) is a second audit and pays again: 9 + 9 = 18.

Only the pipeline is wrapped (it raises on the first two calls, then runs the real pipeline over the fake router); the endpoint, the
token check, council_flow and the budget are the real ones.
"""
import time
from contextlib import ExitStack
from unittest.mock import MagicMock, patch

import jwt
import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

import main
from agents import council_service
from config.budget import DEEP_UNITS, council_budget
from tests.council_fakes import make_packets, make_router

SERVICE_SECRET = "s" * 40
ACCOUNT = "acct-charge-1"


def tok():
    return jwt.encode({"exp": int(time.time()) + 60, "typ": "measure", "accountId": ACCOUNT}, SERVICE_SECRET, algorithm="HS256")


@pytest.fixture
def client(monkeypatch):
    council_budget.reset()
    monkeypatch.setenv("ML_SERVICE_TOKEN_SECRET", SERVICE_SECRET)
    monkeypatch.setenv("COUNCIL_DAILY_RUN_CAP", "100")
    monkeypatch.setenv("COUNCIL_ACCOUNT_RUNS_PER_HOUR", "10")
    monkeypatch.setattr(main, "council_enabled", lambda: True)
    yield TestClient(main.app)
    council_budget.reset()


def _stack(fail_first: int):
    router, _ = make_router()
    packets = make_packets()
    db = AsyncMongoMockClient()["fillscore"]
    real = council_service.run_council_pipeline
    calls = {"n": 0}

    async def load(*_a, **_k):
        return packets, []

    async def flaky(*a, **k):
        calls["n"] += 1
        if calls["n"] <= fail_first:
            raise RuntimeError("provider dropped the connection")
        return await real(*a, **k)

    stack = ExitStack()
    stack.enter_context(patch("agents.council_service._router", return_value=router))
    stack.enter_context(patch("agents.metrics.loader.load_run_inputs", load))
    stack.enter_context(patch("agents.persistence._get_db", return_value=(MagicMock(), db)))
    stack.enter_context(patch("agents.council_service.run_council_pipeline", flaky))
    return stack, calls


def post(c, charge_key):
    body = {"accountId": ACCOUNT, "symbol": "BTCUSDT", "mode": "deep"}
    if charge_key is not None:
        body["chargeKey"] = charge_key
    return c.post("/internal/review", json=body, headers={"Authorization": f"Bearer {tok()}"})


def used_units():
    return council_budget.status(ACCOUNT)["used"]["account"]["unitsUsed"]


def test_a_job_that_fails_twice_then_succeeds_is_charged_once(client):
    stack, calls = _stack(fail_first=2)
    with stack:
        assert post(client, "job-aaa").status_code == 500
        assert post(client, "job-aaa").status_code == 500
        ok = post(client, "job-aaa")
    assert ok.status_code == 200, ok.text
    assert calls["n"] == 3                       # three attempts reached the pipeline: the budget let each one run
    assert used_units() == DEEP_UNITS            # 9, not 27


def test_another_job_is_another_audit_and_pays_again(client):
    stack, _ = _stack(fail_first=1)
    with stack:
        assert post(client, "job-bbb").status_code == 500
        assert post(client, "job-bbb").status_code == 200
        # same data: the content-hash cache answers the second job, so it does not reach the budget at all
    assert used_units() == DEEP_UNITS
    council_budget.reset()
    stack, _ = _stack(fail_first=2)
    with stack:
        assert post(client, "job-ccc").status_code == 500
        assert post(client, "job-ddd").status_code == 500
    assert used_units() == 2 * DEEP_UNITS        # two different jobs: 9 + 9 = 18


def test_without_a_charge_key_each_request_pays_as_before(client):
    stack, _ = _stack(fail_first=2)
    with stack:
        assert post(client, None).status_code == 500
        assert post(client, None).status_code == 500
    assert used_units() == 2 * DEEP_UNITS


def test_a_charge_key_is_per_account(client):
    council_budget.try_acquire("acct-other", DEEP_UNITS, charge_key="job-eee")
    stack, _ = _stack(fail_first=1)
    with stack:
        assert post(client, "job-eee").status_code == 500
    assert used_units() == DEEP_UNITS            # the other account's use of the same key does not make this one free


def test_the_budget_charges_a_key_once_and_a_refusal_records_nothing():
    from config.budget import RunBudget
    b = RunBudget(per_account_limit=1, daily_limit=0, clock=lambda: 1000.0)
    assert b.try_acquire("a", DEEP_UNITS, charge_key="k1").allowed
    assert b.try_acquire("a", DEEP_UNITS, charge_key="k1").allowed      # the same job again: free
    assert not b.try_acquire("a", DEEP_UNITS, charge_key="k2").allowed  # 9 + 9 > 9: refused
    assert b.status("a")["used"]["account"]["unitsUsed"] == DEEP_UNITS
    b2 = RunBudget(per_account_limit=1, daily_limit=0, clock=lambda: 1000.0)
    b2.try_acquire("a", DEEP_UNITS)                                     # the hour is full
    assert not b2.try_acquire("a", DEEP_UNITS, charge_key="k3").allowed
    b2.reset()
    assert b2.try_acquire("a", DEEP_UNITS, charge_key="k3").allowed      # k3 was refused before, so it was never recorded as paid
