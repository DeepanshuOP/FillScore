"""The demo fills against the public trades: computed offline from the committed stored prints (orders of 2026-12-03, step 4).

Hand fixture (the arithmetic of tests/measure/test_fill_vs_print.py). Order o1 on BTCUSDT, prints (aggId, ts, price, qty, isBuyerMaker),
fill times T = 1_704_067_200_000 (2024-01-01T00:00:00Z):
    id 10 at T-2000 100.04 seller-initiated (isBuyerMaker 1); id 11 at T-1000 100.08 buyer-initiated (0)
    t1 BUY 100.10 at T:          mid 100.06, 100.04 / 100.06 -> (100.10 - 100.06) / 100.06 x 10,000 = 3.9976 bps
    t2 SELL 100.10 at T + 10000: the last prints are 11 s old: no value, "no public trade on one side within 5 s"
Order o2 (a window the cut truncated, ids 20 and 25 are not consecutive, `truncated` true) at the same instants, buy 100.06: 0 bps.
Order o3 (not truncated, ids 30 and 32): the hole is a data gap and the script stops.
Coverage of the first fixture (t1, t2, o2's fill): 3 fills, 2 with a value (t1 and o2's), 1 without (t2).
"""
import json
from pathlib import Path

import pytest

from measure.data.rest import DataGapError
from scripts.fill_vs_public_demo import backend_ts_text, check, compute_demo, render

T = 1_704_067_200_000
ISO = "2024-01-01T00:00:00.000Z"


def _window(symbol, rows, truncated=False):
    return {"symbol": symbol, "arrivalMs": T - 3000, "fromMs": T - 8000, "toMs": T + 15000, "total": len(rows), "truncated": truncated, "files": [], "fills": [T], "prints": rows}


def _trade(trade_id, order_id, side, price, iso=ISO, symbol="BTCUSDT"):
    return {"tradeId": trade_id, "orderId": order_id, "symbol": symbol, "side": side, "executionPrice": price, "executedAt": iso}


def _demo(tmp_path, windows, trades):
    d = tmp_path / "demo-x"
    d.mkdir()
    (d / "prints.json").write_text(json.dumps({"windows": windows}))
    (d / "trades.json").write_text(json.dumps(trades))
    return d


PRINTS = [[10, T - 2000, 100.04, 1.0, 1], [11, T - 1000, 100.08, 1.0, 0]]
LATER = "2024-01-01T00:00:10.000Z"


def test_hand_values_and_coverage(tmp_path):
    d = _demo(tmp_path, {"o1": _window("BTCUSDT", PRINTS), "o2": _window("BTCUSDT", [[20, T - 2000, 100.04, 1.0, 1], [25, T - 1000, 100.08, 1.0, 0]], True)},
              [_trade("t1", "o1", "BUY", 100.10), _trade("t2", "o1", "SELL", 100.10, LATER), _trade("t3", "o2", "BUY", 100.06)])
    res = compute_demo(d)
    f = res["fills"]
    assert f["t1"]["bps"] == pytest.approx(3.9976, abs=1e-4) and f["t1"]["side"] == "buy" and f["t1"]["reason"] is None
    assert f["t2"] == {"bps": None, "mid": None, "side": "sell", "reason": "no public trade on one side within 5 s"}
    assert f["t3"]["bps"] == pytest.approx(0.0, abs=1e-9)                      # the cut window may skip ids
    assert res["coverage"] == {"fills": 3, "covered": 2, "reasons": {"no public trade on one side within 5 s": 1}}
    assert res["methodVersion"] == "fill-vs-public/1"


def test_a_gap_in_a_window_that_was_not_cut_is_a_data_gap(tmp_path):
    d = _demo(tmp_path, {"o3": _window("BTCUSDT", [[30, T - 2000, 100.04, 1.0, 1], [32, T - 1000, 100.08, 1.0, 0]])}, [_trade("t4", "o3", "BUY", 100.10)])
    with pytest.raises(DataGapError, match="31"):
        compute_demo(d)


def test_a_fill_with_no_stored_window_stops_the_build_never_a_silent_gap(tmp_path):
    d = _demo(tmp_path, {"o1": _window("BTCUSDT", PRINTS)}, [_trade("t9", "ghost", "BUY", 100.10)])
    with pytest.raises(ValueError, match="ghost"):
        compute_demo(d)


def test_a_window_of_another_symbol_is_refused(tmp_path):
    d = _demo(tmp_path, {"o1": _window("ETHUSDT", PRINTS)}, [_trade("t1", "o1", "BUY", 100.10)])
    with pytest.raises(ValueError, match="symbol"):
        compute_demo(d)


def test_check_passes_on_a_fresh_build_and_fails_on_a_changed_file(tmp_path):
    d = _demo(tmp_path, {"o1": _window("BTCUSDT", PRINTS)}, [_trade("t1", "o1", "BUY", 100.10)])
    (d / "fill_vs_public.json").write_text(render(compute_demo(d)))
    assert check(tmp_path, write_backend=None) == []
    (d / "fill_vs_public.json").write_text(render(compute_demo(d)).replace("3.99", "3.98"))
    problems = check(tmp_path, write_backend=None)
    assert problems and "demo-x" in problems[0]


def test_the_backend_copy_is_one_json_string_per_demo(tmp_path):
    d = _demo(tmp_path, {"o1": _window("BTCUSDT", PRINTS)}, [_trade("t1", "o1", "BUY", 100.10)])
    (d / "fill_vs_public.json").write_text(render(compute_demo(d)))
    text = backend_ts_text(tmp_path)
    assert "export const DEMO_FILL_VS_PUBLIC_JSON" in text and "'demo-x': '" in text


COMMITTED = Path(__file__).resolve().parents[1] / "demo_v2" / "out"


def test_the_committed_artifacts_are_the_computation_of_the_committed_prints():
    assert check(COMMITTED) == []


@pytest.mark.parametrize("demo,fills,covered", [("demo-moderate", 607, 503), ("demo-aggressive", 721, 606), ("demo-disciplined", 385, 300)])
def test_coverage_equals_the_numbers_of_the_research_log(demo, fills, covered):
    # LOG §AN, computed there by a read-only script with the same rule: 82.9%, 84.0%, 77.9%
    cov = json.loads((COMMITTED / demo / "fill_vs_public.json").read_text())["coverage"]
    assert (cov["fills"], cov["covered"]) == (fills, covered)
