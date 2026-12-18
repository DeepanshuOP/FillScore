"""Design v7 print tiles: quantized binary form of raw prints (delta time, price relative to a reference, side, size bucket).

Hand fixture (agg id, ts ms, price, qty, is_buyer_maker), tile start t0 = 1000 ms, reference price 100.00 = 10000 ticks:
    11  1000 100.00 0.00001 F  buyer-initiated     12  1000 100.01 0.5 T  seller-initiated
    13  1003  99.98 1.0     F  buyer-initiated     14  1500 100.00 0.00003 T  seller-initiated
Time steps (each print minus the one before; the first minus t0):   0, 0, 3, 497          largest 497 > 255 -> 2 bytes each
Price relative to the reference, in ticks:                          0, +1, -2, 0         fits a signed byte -> 1 byte each
Size in units of 1e-5 BTC:  1, 50000, 100000, 3. Bucket = floor(log2(units)):
    1 -> 0 (2^0 = 1 <= 1 < 2);  50000 -> 15 (32768 <= 50000 < 65536);  100000 -> 16 (65536 <= 100000 < 131072);  3 -> 1 (2 <= 3 < 4)
Flag byte = bucket * 2 + (1 if buyer-initiated else 0):  0*2+1 = 1;  15*2+0 = 30;  16*2+1 = 33;  1*2+0 = 2
Length: 4 (print count) + 2 (widths of the time and price columns) + 4*2 + 4*1 + 4*1 = 22 bytes.
"""
import numpy as np
import pytest

from design_v7.prints import bucket_range, decode_prints, encode_prints
from measure.data.aggtrades import AggTradeWindow


def hand_window():
    return AggTradeWindow.from_rows("X", [
        (11, 100.00, 0.00001, 1000, False), (12, 100.01, 0.5, 1000, True),
        (13, 99.98, 1.0, 1003, False), (14, 100.00, 0.00003, 1500, True)])


def test_hand_computed_bytes():
    raw = encode_prints(hand_window(), t0_ms=1000, ref_ticks=10000)
    assert len(raw) == 22
    assert int.from_bytes(raw[:4], "little") == 4
    assert list(raw[4:6]) == [2, 1]                                   # widths of the time and price columns
    assert list(raw[6:14]) == [0, 0, 0, 0, 3, 0, 0xF1, 0x01]          # 0, 0, 3, 497 (0x01F1) little endian
    assert list(raw[14:18]) == [0, 1, 254, 0]                         # 0, +1, -2 (two's complement 254), 0
    assert list(raw[18:22]) == [1, 30, 33, 2]                         # flag bytes


def test_round_trip_keeps_time_and_price_exactly_and_the_size_inside_its_bucket():
    w = hand_window()
    d = decode_prints(encode_prints(w, 1000, 10000), t0_ms=1000, ref_ticks=10000)
    assert d.ts_ms.tolist() == [1000, 1000, 1003, 1500]
    assert d.price_ticks.tolist() == [10000, 10001, 9998, 10000]
    assert d.buyer_initiated.tolist() == [True, False, True, False]
    assert d.bucket.tolist() == [0, 15, 16, 1]
    for b, q in zip(d.bucket, w.qty):
        lo, hi = bucket_range(int(b))
        assert lo <= round(q * 1e5) < hi


def test_bucket_range_is_a_power_of_two_interval_in_units_of_1e5():
    assert bucket_range(0) == (1, 2)
    assert bucket_range(15) == (32768, 65536)
    assert bucket_range(16) == (65536, 131072)


def test_a_price_far_from_the_reference_widens_the_price_column():
    w = AggTradeWindow.from_rows("X", [(1, 100.00, 1.0, 10, False), (2, 400.00, 1.0, 20, False)])   # +30000 ticks: above 127, below 32767
    raw = encode_prints(w, 10, 10000)
    assert raw[5] == 2                                                 # a signed 16-bit value holds up to 32767
    assert decode_prints(raw, 10, 10000).price_ticks.tolist() == [10000, 40000]
    w2 = AggTradeWindow.from_rows("X", [(1, 100.00, 1.0, 10, False), (2, 1000.00, 1.0, 20, False)])  # +90000 ticks -> 4 bytes
    raw2 = encode_prints(w2, 10, 10000)
    assert raw2[5] == 4
    assert decode_prints(raw2, 10, 10000).price_ticks.tolist() == [10000, 100000]


def test_a_print_before_the_tile_start_is_an_error():
    with pytest.raises(ValueError, match="before the tile start"):
        encode_prints(hand_window(), t0_ms=1001, ref_ticks=10000)


def test_a_zero_quantity_is_an_error():
    w = AggTradeWindow.from_rows("X", [(1, 100.00, 0.0, 10, False)])
    with pytest.raises(ValueError, match="quantity"):
        encode_prints(w, 10, 10000)


def test_an_empty_tile_round_trips():
    w = AggTradeWindow.from_rows("X", [])
    d = decode_prints(encode_prints(w, 0, 10000), 0, 10000)
    assert len(d.ts_ms) == 0


def test_decoded_times_are_sorted_so_a_reader_can_binary_search_them():
    d = decode_prints(encode_prints(hand_window(), 1000, 10000), 1000, 10000)
    assert np.all(np.diff(d.ts_ms) >= 0)
