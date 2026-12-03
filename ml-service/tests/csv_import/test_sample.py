"""The committed sample broker file (A5, orders of 2026-11-23): 24 synthetic Kraken fills whose times and prices are real BTCUSDT prints
(Binance aggTrades, the first print at or after :13 of the minutes :07, :24 and :41 of two hours on each of 2026-09-02 to 2026-09-05).
It goes through the same check as a user's file (csv_import.service.run_check).

Hand count: 4 days x 2 hours x 3 minutes = 24 fills, 6 a day; the fee is 0.1% of cost (the published base spot rate), so every fill's
fee_bps is 0.001 x cost / cost x 1e4 = 10.0.
Hand tape for the check: a bid-side print P - 1 two seconds before each fill and an ask-side print P + 1 one second before, so the mid
before a fill at price P is P and its effective half-spread is (P - P) / P x 1e4 = 0.0 bps; total = 0.0 + 10.0 = 10.0 bps."""
import hashlib
import time

import jwt
import pytest
from fastapi.testclient import TestClient

import main
from csv_import import sample
from csv_import.kraken import parse_trades
from csv_import.service import run_check
from measure.data.aggtrades import AggTradeWindow


def test_the_file_reads_as_24_fills_six_a_day_none_skipped():
    p = parse_trades(sample.sample_csv())
    assert len(p.fills) == 24 and p.skipped == [] and p.fee_known
    days = sorted({__import__("datetime").datetime.fromtimestamp(f.ts_ms / 1000, __import__("datetime").timezone.utc).strftime("%Y-%m-%d") for f in p.fills})
    assert days == ["2026-09-02", "2026-09-03", "2026-09-04", "2026-09-05"]
    assert all(f.base == "XBT" and f.quote == "USD" for f in p.fills)
    assert all(f.fee_bps == pytest.approx(10.0, abs=1e-4) for f in p.fills)


def test_the_file_is_pinned_a_change_is_a_decision():
    assert hashlib.sha256(sample.sample_csv().encode()).hexdigest() == sample.SAMPLE_SHA256


class HandSource:
    """For every fill: bid print P - 1 at t - 2000 and ask print P + 1 at t - 1000 (P from the file), whatever window is asked."""
    def __init__(self):
        self.calls = 0
        rows, i = [], 1
        for f in parse_trades(sample.sample_csv()).fills:
            rows += [(i, f.price - 1, 1.0, f.ts_ms - 2000, True), (i + 1, f.price + 1, 1.0, f.ts_ms - 1000, False)]
            i += 2
        self.window = AggTradeWindow.from_rows("BTCUSDT", rows, [])

    def __call__(self, symbol, start, end):
        self.calls += 1
        return self.window.between(start, end + 1)


def test_run_sample_is_the_same_check_with_the_label():
    r = sample.run_sample(HandSource())
    assert r["sample"] == {"label": "Sample file: synthetic fills, real prices", "sha256": sample.SAMPLE_SHA256}
    assert r["summary"]["fills"] == 24 and r["summary"]["measured"] == 24
    assert r["summary"]["median_eff_half_bps"] == pytest.approx(0.0, abs=1e-6)
    assert all(f["total_bps"] == pytest.approx(10.0, abs=1e-4) for f in r["fills"])
    assert r["stored"] is False
    plain = run_check("kraken", sample.sample_csv(), None, HandSource())
    assert {k: v for k, v in r.items() if k != "sample"} == plain          # nothing else differs from a user's file


client = TestClient(main.app)


def _service_headers(account="sample-file"):
    now = int(time.time())
    t = jwt.encode({"typ": "measure", "accountId": account, "iat": now, "exp": now + 120}, main._service_token_secret() or "", algorithm="HS256")
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    from csv_import import gate
    monkeypatch.setenv("ML_SERVICE_TOKEN_SECRET", "s" * 40)
    gate.reset()
    import measure.service as svc
    monkeypatch.setattr(svc, "rest_source", HandSource())
    yield
    gate.reset()


def test_the_internal_route_needs_the_service_token_and_takes_no_body_content():
    assert client.post("/internal/csv-sample", json={"accountId": "sample-file"}).status_code == 401
    r = client.post("/internal/csv-sample", json={"accountId": "sample-file"}, headers=_service_headers())
    assert r.status_code == 200 and r.json()["sample"]["label"] == "Sample file: synthetic fills, real prices"
    assert client.post("/internal/csv-sample", json={"accountId": "other"}, headers=_service_headers()).status_code == 403


def test_a_user_token_is_not_a_service_token():
    t = jwt.encode({"exp": int(time.time()) + 300, "userId": "acct-x", "typ": "access"}, main.JWT_ACCESS_SECRET, algorithm="HS256")
    assert client.post("/internal/csv-sample", json={"accountId": "sample-file"}, headers={"Authorization": f"Bearer {t}"}).status_code == 401


def test_a_pause_from_the_market_data_source_does_not_touch_the_sample():
    # Changed on purpose (live-site fixes, step 1, 2026-12-03). It used to assert 503 market_data_busy: the sample fetched public trades from the
    # exchange, so a pause on our requests stopped it. The sample now reads a recorded fixture and makes no exchange call, so a pause (which
    # protects the exchange from our requests) has nothing to protect here and must not refuse it; a user's own file still honours the pause.
    from csv_import import gate
    gate.set_cooldown(30)
    r = client.post("/internal/csv-sample", json={"accountId": "sample-file"}, headers=_service_headers())
    assert r.status_code == 200 and r.json()["summary"]["measured"] == 24


# ---- the recorded public trades (live-site fixes, step 1, 2026-12-03) -----------------------------------------------------------------

def _no_exchange(monkeypatch):
    """Every way this process could reach the exchange raises: a test that passes under it made no exchange call."""
    import requests
    import measure.data.rest as rest

    def boom(*a, **k):
        raise AssertionError("an exchange call was made")
    monkeypatch.setattr(requests, "get", boom)
    monkeypatch.setattr(requests.Session, "request", boom)
    monkeypatch.setattr(rest, "http_get_json", boom)


def test_the_sample_check_makes_no_exchange_call(monkeypatch):
    _no_exchange(monkeypatch)
    r = sample.run_sample()                                   # no source given: the recorded public trades
    assert r["summary"]["fills"] == 24 and r["summary"]["measured"] == 24 and r["summary"]["unmeasured"] == 0
    assert r["sample"]["label"] == "Sample file: synthetic fills, real prices"


def test_the_internal_route_reads_no_exchange_even_while_the_gate_is_full_or_paused(monkeypatch):
    from csv_import import gate
    _no_exchange(monkeypatch)
    import measure.service as svc
    monkeypatch.setattr(svc, "rest_source", lambda *a: (_ for _ in ()).throw(AssertionError("rest_source used")))
    assert gate.try_enter() and gate.try_enter()               # both slots taken: the gate is full
    gate.set_cooldown(30)
    r = client.post("/internal/csv-sample", json={"accountId": "sample-file"}, headers=_service_headers())
    assert r.status_code == 200 and r.json()["summary"]["measured"] == 24


def _fixture():
    import json
    return json.loads(sample.FIXTURE_PATH.read_text(encoding="utf-8"))


def test_the_fixture_holds_exactly_the_windows_the_check_plans():
    # 24 fills x a 5 000 ms look-back (MAX_QUOTE_AGE_MS), merged by plan_windows: the fixture's keys are the planned keys, nothing more.
    from csv_import.kraken import reference_symbol
    from measure.benchmarks import MAX_QUOTE_AGE_MS
    from measure.service import Need, plan_windows
    needs = [Need(reference_symbol(f.base, f.quote)[0], f.ts_ms - MAX_QUOTE_AGE_MS, f.ts_ms, i) for i, f in enumerate(parse_trades(sample.sample_csv()).fills)]
    planned = [(b.symbol, b.start_ms, b.end_ms) for b in plan_windows(needs)]
    assert [(w["symbol"], w["start_ms"], w["end_ms"]) for w in _fixture()["windows"]] == planned
    assert len(planned) == 24 and all(e - s == 5000 for _, s, e in planned)    # no two sample fills are within 5 s of each other


def test_each_window_row_set_matches_its_recorded_hash_and_has_consecutive_ids():
    from measure.data import rest
    for w in _fixture()["windows"]:
        canon = [{"a": a, "p": p, "q": q, "T": t, "m": m} for a, p, q, t, m in w["rows"]]
        assert rest.rows_sha256(canon) == w["sha256"]
        assert all(cur["a"] == prev["a"] + 1 for prev, cur in zip(canon, canon[1:]))
        assert all(w["start_ms"] <= r["T"] <= w["end_ms"] for r in canon)        # the endpoint's inclusive time bounds
        assert all(isinstance(r["p"], str) and isinstance(r["q"], str) for r in canon)   # as returned, not re-formatted


def test_the_fixture_source_gives_what_the_rest_source_gives_for_the_same_rows():
    # The REST source is rest.fetch_window over the endpoint's pages. Replaying the recorded page of each window through that same function
    # must give the window the fixture source gives: same ids, prices, quantities, times, sides, hash and request weight.
    from measure.data import rest
    import numpy as np
    src = sample.fixture_source()
    for w in _fixture()["windows"]:
        page = [{"a": a, "p": p, "q": q, "T": t, "m": m} for a, p, q, t, m in w["rows"]]
        want = rest.fetch_window(w["symbol"], w["start_ms"], w["end_ms"], get_json=lambda params, page=page: page)
        got = src(w["symbol"], w["start_ms"], w["end_ms"])
        assert len(got) == len(want) and len(got) > 0
        for name in ("agg_id", "price", "qty", "ts_ms", "is_buyer_maker"):
            assert np.array_equal(getattr(got, name), getattr(want, name))
        assert [r.to_dict() for r in got.refs] == [r.to_dict() for r in want.refs] and got.request_weight == want.request_weight


def test_the_fixture_source_never_answers_a_window_it_does_not_hold():
    src = sample.fixture_source()
    with pytest.raises(KeyError):
        src("BTCUSDT", 1, 5001)             # an unknown window is an error, never an empty window read as "no trades"


@pytest.mark.integration
def test_the_fixture_equals_the_rest_answer_it_was_cut_from():
    """Needs the network: run by hand once (`pytest -m integration tests/csv_import/test_sample.py`); the result is recorded in docs/research/LOG.md.
    Every window is fetched again from the public endpoint and its rows must equal the stored rows (finished history does not change)."""
    from measure.data import rest
    for w in _fixture()["windows"]:
        pages = []

        def get(params):
            pages.append(rest.http_get_json(params))
            return pages[-1]
        rest.fetch_window(w["symbol"], w["start_ms"], w["end_ms"], get_json=get)
        rows = list(pages[0]) + [r for p in pages[1:] for r in p if r["T"] <= w["end_ms"]]
        assert [[r["a"], r["p"], r["q"], r["T"], bool(r["m"])] for r in rows] == w["rows"]
