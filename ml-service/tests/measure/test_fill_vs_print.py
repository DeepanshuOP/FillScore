"""Each fill against the public trades (orders of 2026-12-03, step 4; PROPOSAL §4 row 2).

Rule: the mid is the mean of the last buyer-initiated and the last seller-initiated public print strictly before the fill (a print at the
fill's own millisecond is excluded), each at most 5 000 ms older than the fill. A fill with no such print on one side has no value, and
says why. The value is the fill's signed distance from that mid, in bps of the mid, positive = the fill was worse than the mid
(paid above it on a buy, sold below it on a sell): side x (fill - mid) / mid x 10,000 (measure.metrics.effective_half_spread_bps).

Hand values. Fill at T = 1_700_000_100_000 ms. Prints (is_buyer_maker False = buyer was the aggressor = ask side):
    buyer-initiated 100.08 at T - 1 000, seller-initiated 100.04 at T - 2 000
    mid = (100.08 + 100.04) / 2 = 100.06
    buy at 100.10: (100.10 - 100.06) / 100.06 x 10,000 = 0.04 / 100.06 x 10,000 = 3.9976 bps (+4.0 to one decimal)
    sell at 100.02: -(100.02 - 100.06) / 100.06 x 10,000 = +3.9976 bps (the mirror: sold below the mid)
    sell at 100.10: -(100.10 - 100.06) / 100.06 x 10,000 = -3.9976 bps (received above the mid)
    buy at 100.06: 0.0 bps
"""
import pytest

from measure.data.aggtrades import AggTradeWindow
from measure.data.rest import DataGapError
from measure.fill_vs_public import METHOD_VERSION, REASON_ONE_SIDE, fill_vs_public
from measure.metrics import fill_vs_public_bps
from measure.registry import REGISTRY

T = 1_700_000_100_000
SYM = "BTCUSDT"
BUYER, SELLER = False, True        # is_buyer_maker: False = the buyer was the aggressor


def window(prints, symbol=SYM):
    """prints: (age_ms before the fill, price, is_buyer_maker), oldest first; ids are consecutive."""
    rows = [(1000 + i, p, 1.0, T - age, m) for i, (age, p, m) in enumerate(sorted(prints, key=lambda r: -r[0]))]
    return AggTradeWindow.from_rows(symbol, rows)


BASE = [(2000, 100.04, SELLER), (1000, 100.08, BUYER)]


def test_the_registered_formula_on_the_hand_values():
    # D x (fill - mid) / mid x 10,000 with mid = (100.08 + 100.04) / 2 = 100.06
    assert fill_vs_public_bps(1, 100.10, 100.08, 100.04) == pytest.approx(3.9976, abs=1e-4)
    assert fill_vs_public_bps(-1, 100.02, 100.08, 100.04) == pytest.approx(3.9976, abs=1e-4)
    assert fill_vs_public_bps(-1, 100.10, 100.08, 100.04) == pytest.approx(-3.9976, abs=1e-4)
    assert "fill.vs_public_bps" in REGISTRY and REGISTRY["fill.vs_public_bps"].unit == "bps of mid"


def test_buy_above_the_mid_is_plus_four_bps():
    r = fill_vs_public(1, 100.10, T, window(BASE))
    assert r["reason"] is None and r["side"] == "buy"
    assert r["mid"] == pytest.approx(100.06)
    assert r["bps"] == pytest.approx(3.9976, abs=1e-4)
    assert round(r["bps"], 1) == 4.0


def test_sell_mirrors_the_sign():
    below = fill_vs_public(-1, 100.02, T, window(BASE))
    above = fill_vs_public(-1, 100.10, T, window(BASE))
    assert below["side"] == "sell"
    assert below["bps"] == pytest.approx(3.9976, abs=1e-4)      # sold below the mid: worse, positive
    assert above["bps"] == pytest.approx(-3.9976, abs=1e-4)     # sold above the mid: received above, negative


def test_a_fill_at_the_mid_is_zero_not_missing():
    r = fill_vs_public(1, 100.06, T, window(BASE))
    assert r["bps"] == pytest.approx(0.0, abs=1e-9) and r["reason"] is None


def test_a_sell_exactly_at_the_mid_is_plus_zero_never_negative_zero():
    # side -1 x (100.06 - 100.06) = -1 x 0.0 = -0.0 in floating point; a signed zero must not reach a stored value or a JSON file
    import math
    r = fill_vs_public(-1, 100.06, T, window(BASE))
    assert r["bps"] == 0.0 and math.copysign(1.0, r["bps"]) == 1.0


def test_a_print_at_the_fills_own_millisecond_is_excluded():
    # a buyer-initiated print at 200.00 at exactly T would move the mid to (200.00 + 100.04) / 2 if it counted
    with_same_ms = window(BASE + [(0, 200.00, BUYER)])
    assert fill_vs_public(1, 100.10, T, with_same_ms)["mid"] == pytest.approx(100.06)
    # and a print after the fill is excluded too
    after = window(BASE + [(-500, 300.00, SELLER)])
    assert fill_vs_public(1, 100.10, T, after)["mid"] == pytest.approx(100.06)


def test_a_print_exactly_5000_ms_old_counts_and_5001_does_not():
    on_edge = window([(5000, 100.04, SELLER), (1000, 100.08, BUYER)])
    assert fill_vs_public(1, 100.10, T, on_edge)["mid"] == pytest.approx(100.06)
    too_old = fill_vs_public(1, 100.10, T, window([(5001, 100.04, SELLER), (1000, 100.08, BUYER)]))
    assert too_old["bps"] is None and too_old["mid"] is None
    assert too_old["reason"] == REASON_ONE_SIDE == "no public trade on one side within 5 s"


def test_the_last_print_on_each_side_is_the_one_used():
    # older prints on a side are ignored: the last buyer-initiated before the fill is 100.08, the last seller-initiated 100.04
    w = window([(4000, 90.00, BUYER), (3000, 95.00, SELLER)] + BASE)
    assert fill_vs_public(1, 100.10, T, w)["mid"] == pytest.approx(100.06)


def test_one_side_missing_is_insufficient_data_with_the_reason_never_zero():
    only_buyers = fill_vs_public(1, 100.10, T, window([(1000, 100.08, BUYER), (2000, 100.07, BUYER)]))
    only_sellers = fill_vs_public(-1, 100.10, T, window([(1000, 100.04, SELLER)]))
    none = fill_vs_public(1, 100.10, T, window([]))
    for r in (only_buyers, only_sellers, none):
        assert r["bps"] is None and r["mid"] is None
        assert r["reason"] == "no public trade on one side within 5 s"
        assert r["methodVersion"] == METHOD_VERSION


def test_the_method_version_is_recorded_on_every_result():
    assert METHOD_VERSION == "fill-vs-public/1"
    assert fill_vs_public(1, 100.10, T, window(BASE))["methodVersion"] == "fill-vs-public/1"


def test_prints_whose_ids_are_not_consecutive_raise_the_existing_data_gap_error():
    rows = [(1000, 100.04, 1.0, T - 2000, SELLER), (1002, 100.08, 1.0, T - 1000, BUYER)]      # id 1001 is missing
    with pytest.raises(DataGapError, match="1001"):
        fill_vs_public(1, 100.10, T, AggTradeWindow.from_rows(SYM, rows))


def test_a_cut_window_may_skip_ids_when_the_caller_says_so():
    rows = [(1000, 100.04, 1.0, T - 2000, SELLER), (1002, 100.08, 1.0, T - 1000, BUYER)]
    r = fill_vs_public(1, 100.10, T, AggTradeWindow.from_rows(SYM, rows), check_ids=False)
    assert r["mid"] == pytest.approx(100.06)


def test_bad_input_is_refused():
    for side in (0, 2, True):
        with pytest.raises(ValueError):
            fill_vs_public(side, 100.10, T, window(BASE))
    for price in (0.0, -1.0, float("nan"), float("inf")):
        with pytest.raises(ValueError):
            fill_vs_public(1, price, T, window(BASE))
