"""The measurement job stores each new fill's value against the public trades, with the method version (orders of 2026-12-03, step 4).

Hand values, on the tape of test_service.py (offsets from B): fill 1 buy 100.02 at +20 000: last buyer-initiated 100.02 at +19 000, last
seller-initiated 100.00 at +18 000, mid 100.01, (100.02 - 100.01) / 100.01 x 10,000 = 0.99990001 bps. Fill 2 buy 100.04 at +30 000:
100.04 at +29 000 and 100.02 at +28 000, mid 100.03, (100.04 - 100.03) / 100.03 x 10,000 = 0.99970009 bps.
A fill with one side only: buy 100.01 at +9 500 has the buyer-initiated 100.01 at +9 000 and, before it, the seller-initiated 99.99 at
+8 000 (age 1 500): both sides, mid 100.00. A buy at +8 500 has only the seller-initiated print at +8 000: the job's own mid falls back to
that last trade (quote quality last_trade), the value against the public trades says "no public trade on one side within 5 s".
"""
import pytest

from marketdata.field_registry import assert_writable
from measure.data.aggtrades import AggTradeWindow
from measure.enrich_fill import FillInput, measure_fill
from measure.service import measure_account

from .test_service import ACC, B, NOW, S, Source, db, dt, trade  # noqa: F401  (db is a fixture)

REASON = "no public trade on one side within 5 s"


def test_the_stored_measurement_carries_the_value_and_the_method_version(db):
    measure_account(db, ACC, Source(), NOW)
    f1 = db.trades.find_one({"_id": 1})["measurement"]["fillVsPublic"]
    f2 = db.trades.find_one({"_id": 2})["measurement"]["fillVsPublic"]
    assert f1["bps"] == pytest.approx(0.99990001, abs=1e-8) and f1["mid"] == pytest.approx(100.01, abs=1e-12)
    assert f2["bps"] == pytest.approx(0.99970009, abs=1e-8) and f2["mid"] == pytest.approx(100.03, abs=1e-12)
    for f in (f1, f2):
        assert f["side"] == "buy" and f["reason"] is None and f["methodVersion"] == "fill-vs-public/1"


def test_one_side_only_keeps_the_jobs_mid_but_has_no_value_against_the_public_trades():
    m = measure_fill(FillInput("t", "XUSDT", 1, 100.01, 1.0, B + 8500), S, tick=0.01)
    assert m["quoteQuality"] == "last_trade" and m["effHalfBps"] is not None     # the job's own measurement, unchanged
    assert m["fillVsPublic"]["bps"] is None and m["fillVsPublic"]["reason"] == REASON


def test_a_fill_with_no_fresh_print_still_records_the_reason():
    m = measure_fill(FillInput("t", "XUSDT", 1, 100.01, 1.0, B + 60_000), S, tick=0.01)
    assert m["unmeasuredReason"] and m["fillVsPublic"]["bps"] is None and m["fillVsPublic"]["reason"] == REASON
    assert m["fillVsPublic"]["methodVersion"] == "fill-vs-public/1"


def test_the_stored_keys_are_in_the_field_registry(db):
    measure_account(db, ACC, Source(), NOW)
    m = db.trades.find_one({"_id": 1})["measurement"]
    assert_writable("Trade", "measurement", m, "ml-service/measure/service.py")      # raises on a key the registry does not list
    assert "fillVsPublic" in m
