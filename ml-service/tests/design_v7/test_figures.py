"""Design v7 order figures: one order's mid, effective cost, realized spread and price impact, in bps and in dollars, computed by the
repo's own measurement code (`measure_fill`) and checked against the open-source package `fillscore-metrics`.

Hand fixture. Prints (id, price, qty, ts ms, is_buyer_maker; False = buyer-initiated, True = seller-initiated):
    1 100.02 @ 9000 F   2 99.98 @ 9500 T   3 99.96 @ 10500 F   4 99.92 @ 10800 T   5 100.10 @ 24000 F   6 100.06 @ 24500 T
Order: SELL (D = -1), two fills at t = 10000: 1.0 at 99.98 and 3.0 at 99.99. Quantity 4.0, average price (99.98 + 3 x 99.99)/4 = 99.9875.
Quote at t: last buyer-initiated before 10000 is id1 100.02 (age 1000), last seller-initiated is id2 99.98 (age 500) -> mid 100.00, quoted spread 0.04.
Effective half-spread, D (fill - mid)/mid x 1e4:  fill 1: -(99.98 - 100)/100 x 1e4 = 2.0;  fill 2: -(99.99 - 100)/100 x 1e4 = 1.0
    order (quantity weighted) (1 x 2.0 + 3 x 1.0)/4 = 1.25 bps.   Dollars: sum D (p - mid) q = -(-0.02 x 1 + -0.01 x 3) = 0.05. Mid notional 100 x 4 = 400;
    0.05 / 400 x 1e4 = 1.25 (the same, as it must be).
Horizon 1 s (t' = 11000): last buyer-initiated id3 99.96 (age 500), last seller-initiated id4 99.92 (age 200) -> later mid 99.94.
    realized = D (fill - mid')/mid: fill 1 -(99.98 - 99.94) = -0.04 -> -4.0 bps; fill 2 -(99.99 - 99.94) = -0.05 -> -5.0; order (1 x -4 + 3 x -5)/4 = -4.75 bps; dollars -(0.04 x 1 + 0.05 x 3) = -0.19
    impact   = D (mid' - mid)/mid = -(99.94 - 100)/100 x 1e4 = +6.0 bps; dollars -(99.94 - 100) x 4 = 0.24.   -4.75 + 6.0 = 1.25 and -0.19 + 0.24 = 0.05: opposite signs.
Horizon 15 s (t' = 25000): id5 100.10 (age 1000), id6 100.06 (age 500) -> later mid 100.08.
    realized: fill 1 -(99.98 - 100.08) = 0.10 -> +10.0; fill 2 -(99.99 - 100.08) = 0.09 -> +9.0; order (10 + 27)/4 = +9.25 bps; dollars 0.10 + 0.27 = 0.37
    impact = -(100.08 - 100)/100 x 1e4 = -8.0 bps; dollars -(0.08 x 4) = -0.32.   9.25 - 8.0 = 1.25 and 0.37 - 0.32 = 0.05: opposite signs again, the other way.
Horizons 60 s and 300 s: the last print (24500) is older than 5000 ms at t' = 70000 and 310000 -> no mid: the values are None, never zero.
"""
import importlib
import sys
from pathlib import Path

import pytest

from design_v7.figures import fmt_bps, fmt_money, fmt_price, fmt_usd, fmt_usd4, order_figures
from measure.data.aggtrades import AggTradeWindow
from measure.enrich_fill import FillInput

PKG_ROOT = Path(__file__).resolve().parents[3] / "packages" / "fillscore-metrics"


def W():
    return AggTradeWindow.from_rows("X", [
        (1, 100.02, 1.0, 9000, False), (2, 99.98, 1.0, 9500, True), (3, 99.96, 1.0, 10500, False),
        (4, 99.92, 1.0, 10800, True), (5, 100.10, 1.0, 24000, False), (6, 100.06, 1.0, 24500, True)])


FILLS = [FillInput("f1", "X", -1, 99.98, 1.0, 10000), FillInput("f2", "X", -1, 99.99, 3.0, 10000)]


def test_the_hand_computed_order_figures():
    f = order_figures(FILLS, W(), tick=0.01)
    assert f["quote"]["mid"] == pytest.approx(100.0)
    assert f["quote"]["quality"] == "two_sided"
    assert (f["quote"]["ask"]["price"], f["quote"]["ask"]["tsMs"]) == (100.02, 9000)
    assert (f["quote"]["bid"]["price"], f["quote"]["bid"]["tsMs"]) == (99.98, 9500)
    assert f["qty"] == pytest.approx(4.0)
    assert f["avgPrice"] == pytest.approx(99.9875)
    assert f["effective"]["bps"] == pytest.approx(1.25)
    assert f["effective"]["usd"] == pytest.approx(0.05)
    h1, h15 = f["horizons"]["1"], f["horizons"]["15"]
    assert h1["laterMid"]["mid"] == pytest.approx(99.94)
    assert (h1["realizedBps"], h1["impactBps"]) == (pytest.approx(-4.75), pytest.approx(6.0))
    assert (h1["realizedUsd"], h1["impactUsd"]) == (pytest.approx(-0.19), pytest.approx(0.24))
    assert h15["laterMid"]["mid"] == pytest.approx(100.08)
    assert (h15["realizedBps"], h15["impactBps"]) == (pytest.approx(9.25), pytest.approx(-8.0))
    assert (h15["realizedUsd"], h15["impactUsd"]) == (pytest.approx(0.37), pytest.approx(-0.32))


def test_realized_and_impact_have_opposite_signs_and_still_add_to_the_effective_cost():
    f = order_figures(FILLS, W(), 0.01)
    for h in ("1", "15"):
        v = f["horizons"][h]
        assert v["realizedBps"] * v["impactBps"] < 0
        assert v["realizedBps"] + v["impactBps"] == pytest.approx(f["effective"]["bps"], abs=1e-9)
        assert v["realizedUsd"] + v["impactUsd"] == pytest.approx(f["effective"]["usd"], abs=1e-9)


def test_a_horizon_without_a_fresh_mid_is_none_and_never_zero():
    f = order_figures(FILLS, W(), 0.01)
    assert f["horizons"]["60"] is None and f["horizons"]["300"] is None


def test_fills_that_do_not_share_one_millisecond_are_refused():
    other = [FILLS[0], FillInput("f3", "X", -1, 99.99, 3.0, 10001)]
    with pytest.raises(ValueError, match="same millisecond"):
        order_figures(other, W(), 0.01)


def test_fills_on_different_sides_are_refused():
    mixed = [FILLS[0], FillInput("f3", "X", 1, 99.99, 3.0, 10000)]
    with pytest.raises(ValueError, match="one side"):
        order_figures(mixed, W(), 0.01)


def test_no_fills_is_an_error():
    with pytest.raises(ValueError):
        order_figures([], W(), 0.01)


def test_a_fill_without_a_fresh_mid_gives_no_figures_not_zeros():
    f = order_figures([FillInput("f9", "X", -1, 99.99, 1.0, 900000)], W(), 0.01)
    assert f["quote"]["mid"] is None and f["effective"] is None and f["horizons"] == {}


@pytest.fixture(scope="module")
def pkg():
    sys.path.insert(0, str(PKG_ROOT))
    try:
        for name in [n for n in sys.modules if n == "fillscore_metrics" or n.startswith("fillscore_metrics.")]:
            del sys.modules[name]
        yield importlib.import_module("fillscore_metrics")
    finally:
        sys.path.remove(str(PKG_ROOT))
        for name in [n for n in sys.modules if n == "fillscore_metrics" or n.startswith("fillscore_metrics.")]:
            del sys.modules[name]


def test_every_figure_equals_the_open_source_package_computed_from_the_raw_prices(pkg):
    f = order_figures(FILLS, W(), 0.01)
    mid = f["quote"]["mid"]
    q = [fl.qty for fl in FILLS]
    eff = [pkg.effective_half_spread_bps(fl.side, fl.price, mid) for fl in FILLS]
    assert f["effective"]["bps"] == pytest.approx(sum(a * b for a, b in zip(q, eff)) / sum(q))
    for h in ("1", "15"):
        later = f["horizons"][h]["laterMid"]["mid"]
        real = [pkg.realized_half_spread_bps(fl.side, fl.price, mid, later) for fl in FILLS]
        imp = [pkg.price_impact_bps(fl.side, mid, later) for fl in FILLS]
        assert f["horizons"][h]["realizedBps"] == pytest.approx(sum(a * b for a, b in zip(q, real)) / sum(q))
        assert f["horizons"][h]["impactBps"] == pytest.approx(sum(a * b for a, b in zip(q, imp)) / sum(q))
        for e, r, i in zip(eff, real, imp):
            pkg.check_decomposition(e, r, i)


def test_formatters_are_served_text_with_a_true_minus_and_explicit_signs():
    assert fmt_bps(1.25) == "+1.25" and fmt_bps(-4.75) == "\u22124.75" and fmt_bps(0.0) == "0.00"
    # dollars: four decimals below $0.10 (so $0.0137 keeps its meaning), otherwise two
    assert fmt_usd(0.05) == "+$0.0500" and fmt_usd(1.25) == "+$1.25" and fmt_usd(-0.19) == "\u2212$0.19" and fmt_usd(0.013719) == "+$0.0137" and fmt_usd(0.0) == "$0.00"
    # four decimals always, for the line that shows effective = realized + impact in dollars
    assert fmt_usd4(0.013716) == "+$0.0137" and fmt_usd4(-0.4321) == "\u2212$0.4321" and fmt_usd4(0.0) == "$0.0000"
    assert fmt_money(2.6017047) == "$2.60" and fmt_money(-0.0396) == "\u2212$0.04" and fmt_money(-0.001) == "$0.00" and fmt_money(1234.5) == "$1,234.50"
    assert fmt_price(100.0) == "100.00" and fmt_price(42555.415, 3) == "42,555.415"


# v8 (step 3): the fee line of the order, for the inspector's readout. Fee in dollars is the sum of the stored per-fill `feeUsd`;
# the rate is that sum over the executed notional (sum of price x quantity), in bps. Hand fixture: fees 0.02 and 0.18 on notionals
# 20.0 and 180.0: dollars 0.02 + 0.18 = 0.20; bps = 0.20 / (20 + 180) x 1e4 = 10.0.
def test_fee_figure_is_the_stored_fee_over_the_executed_notional():
    from design_v7.figures import fee_figure
    f = fee_figure([0.02, 0.18], [20.0, 180.0])
    assert f["usd"] == pytest.approx(0.20) and f["bps"] == pytest.approx(10.0)
    assert f["text"] == {"usd": "$0.20", "usd4": "$0.2000", "bps": "10.00"}


def test_fee_figure_refuses_what_it_cannot_measure():
    from design_v7.figures import fee_figure
    with pytest.raises(ValueError):
        fee_figure([], [])
    with pytest.raises(ValueError):
        fee_figure([0.02], [20.0, 180.0])
    with pytest.raises(ValueError):
        fee_figure([0.02], [0.0])
