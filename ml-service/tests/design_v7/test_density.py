"""Design v7 density tiles: binning of prints into time-price cells, split by aggressor side, and the binary form.

Hand fixture (ts in ms on a small test clock, price, qty, is_buyer_maker; False = the buyer was the aggressor):
    id1 ts   50 100.05 0.50 F      id4 ts 1000 100.10 1.00 F
    id2 ts  100 100.10 0.50 F      id5 ts 1999 101.50 0.00001 F
    id3 ts  900 100.20 0.25 T      id6 ts 2500 102.99 2.00 T
Grid: t0 = 0, 1000 ms per column, 3 columns; prices from 100.00 (10000 ticks of 0.01), 100 ticks (1.00 USD) per row, 3 rows.
Column of a print = ts // 1000. Row = (ticks - 10000) // 100.
    id1 -> (0, 0)   id2 -> (0, 0)   id3 -> (0, 0)   id4 -> (1, 0)   id5 -> (1, 1)   id6 -> (2, 2)
Cell (0,0): buy prints id1, id2 -> 2; sell print id3 -> 1; buy volume 0.50 + 0.50 = 1.00 BTC = 100000 units of 1e-5; sell 0.25 = 25000.
Cell (1,0): buy 1, 100000.  Cell (1,1): buy 1, 1 unit.  Cell (2,2): sell 1, 2.00 BTC = 200000 units.
Binary form: 4 bytes (cell count) + 6 bytes (the byte width of each of the six columns) + the columns.
    column time-step  [0,1,0,1]            max 1       -> 1 byte
    column row        [0,0,1,2]            max 2       -> 1 byte
    column buy count  [2,1,1,0]            max 2       -> 1 byte
    column sell count [1,0,0,1]            max 1       -> 1 byte
    column buy volume [100000,100000,1,0]  max 100000 > 65535 -> 4 bytes
    column sell volume[25000,0,0,200000]   max 200000  -> 4 bytes
    4 cells x (1+1+1+1+4+4 = 12 bytes) = 48; 4 + 6 + 48 = 58 bytes.
"""
import numpy as np
import pytest

from design_v7.density import DensityCells, Grid, bin_density, decode_density, encode_density
from measure.data.aggtrades import AggTradeWindow

GRID = Grid(t0_ms=0, dt_ms=1000, n_t=3, p0_ticks=10000, dp_ticks=100, n_p=3)


def hand_window():
    return AggTradeWindow.from_rows("X", [
        (1, 100.05, 0.5, 50, False), (2, 100.10, 0.5, 100, False), (3, 100.20, 0.25, 900, True),
        (4, 100.10, 1.0, 1000, False), (5, 101.50, 0.00001, 1999, False), (6, 102.99, 2.0, 2500, True)])


def test_bins_counts_and_volume_by_side_into_sparse_cells_in_time_then_price_order():
    c = bin_density(hand_window(), GRID)
    assert c.ti.tolist() == [0, 1, 1, 2]
    assert c.pi.tolist() == [0, 0, 1, 2]
    assert c.buy_n.tolist() == [2, 1, 1, 0]
    assert c.sell_n.tolist() == [1, 0, 0, 1]
    assert c.buy_vol.tolist() == [100000, 100000, 1, 0]
    assert c.sell_vol.tolist() == [25000, 0, 0, 200000]


def test_nothing_is_dropped_or_invented():
    c = bin_density(hand_window(), GRID)
    assert int(c.buy_n.sum() + c.sell_n.sum()) == 6
    assert int(c.buy_vol.sum() + c.sell_vol.sum()) == 100000 + 25000 + 100000 + 1 + 200000


def test_a_print_outside_the_grid_is_an_error_not_a_silent_drop():
    late = AggTradeWindow.from_rows("X", [(1, 100.05, 1.0, 3000, False)])      # column 3 of 3
    high = AggTradeWindow.from_rows("X", [(1, 103.00, 1.0, 10, False)])         # row 3 of 3
    low = AggTradeWindow.from_rows("X", [(1, 99.99, 1.0, 10, False)])           # row -1
    for w in (late, high, low):
        with pytest.raises(ValueError, match="outside the grid"):
            bin_density(w, GRID)


def test_a_quantity_that_is_not_a_whole_number_of_1e5_units_is_refused():
    w = AggTradeWindow.from_rows("X", [(1, 100.05, 0.000005, 10, False)])
    with pytest.raises(ValueError, match="1e-5"):
        bin_density(w, GRID)


def test_binary_form_has_the_hand_computed_length_and_round_trips():
    c = bin_density(hand_window(), GRID)
    raw = encode_density(c)
    assert len(raw) == 58
    assert int.from_bytes(raw[:4], "little") == 4
    assert list(raw[4:10]) == [1, 1, 1, 1, 4, 4]
    back = decode_density(raw)
    for name in ("ti", "pi", "buy_n", "sell_n", "buy_vol", "sell_vol"):
        assert getattr(back, name).tolist() == getattr(c, name).tolist(), name


def test_a_column_that_does_not_fit_in_four_bytes_is_refused():
    c = DensityCells(ti=np.array([0]), pi=np.array([0]), buy_n=np.array([1]), sell_n=np.array([0]),
                     buy_vol=np.array([2**32]), sell_vol=np.array([0]))
    with pytest.raises(ValueError, match="4 bytes"):
        encode_density(c)


def test_an_empty_tile_round_trips():
    c = bin_density(AggTradeWindow.from_rows("X", []), GRID)
    assert len(c.ti) == 0
    assert len(decode_density(encode_density(c)).ti) == 0
