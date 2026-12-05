"""The measurement job marks the UTC day of each order it measures as dirty in the order aggregates (order of 2026-12-05, phase A).

The backend keeps one precomputed bucket per account and UTC day (backend/src/services/orderAggregates/). A measurement written here
changes the figures of the day the order was PLACED, so this job writes the mark in the same function that writes the measurement.
Mark document: {accountId, day 'YYYY-MM-DD', seq, markedAt}; `seq` counts the writes so a refresh can tell that a write landed after it
read the mark (the backend deletes the mark only when seq is unchanged). Owner of the mark collection's reader: the backend.

Hand values: B = 1_700_000_000_000 ms = 2023-11-14T22:13:20Z. The order is placed at B + 10 s (22:13:30, day 2023-11-14).
"""
from datetime import datetime, timezone

import mongomock

from measure.aggregate_marks import mark_order_day_dirty
from measure.data.aggtrades import AggTradeWindow, MarketDataRef
from measure.service import measure_account

B = 1_700_000_000_000
NOW = B + 3600_000
ACC = "acct-marks"
REF = MarketDataRef("test", "synthetic", "XUSDT", None, None, "0" * 64)
TAPE = [(8000, 99.99, True), (9000, 100.01, False), (18000, 100.00, True), (19000, 100.02, False),
        (28000, 100.02, True), (29000, 100.04, False), (38000, 100.09, True), (39000, 100.11, False)]
S = AggTradeWindow.from_rows("XUSDT", [(i + 1, p, 1.0, B + off, m) for i, (off, p, m) in enumerate(TAPE)], [REF])


def dt(off):
    return datetime.fromtimestamp((B + off) / 1000, tz=timezone.utc).replace(tzinfo=None)


def source(symbol, start, end):
    return S.between(start, end + 1)


def seeded():
    d = mongomock.MongoClient().db
    d.trades.insert_many([
        {"_id": i, "accountId": ACC, "userId": ACC, "dataSource": "real-user", "exchange": "binance", "symbol": "XUSDT", "tradeId": str(i),
         "orderId": "7", "side": "BUY", "executionPrice": p, "quantity": q, "executedAt": dt(off), "feeUsd": f, "isMaker": True}
        for i, (off, p, q, f) in enumerate([(20000, 100.02, 1.0, 0.10), (30000, 100.04, 0.5, 0.05)], start=1)])
    d.orders.insert_one({"accountId": ACC, "exchange": "binance", "symbol": "XUSDT", "orderId": "7", "side": "BUY", "type": "LIMIT",
                         "origQty": 2.0, "executedQty": 1.5, "status": "CANCELED", "createdAt": dt(10000), "updatedAt": dt(40000), "dataSource": "real-user"})
    return d


def test_measuring_an_order_marks_the_day_it_was_placed():
    d = seeded()
    assert measure_account(d, ACC, source, NOW)["orders"] == 1
    marks = list(d.order_aggregate_dirty.find({"accountId": ACC}))
    assert [(m["day"], m["seq"]) for m in marks] == [("2023-11-14", 1)]
    assert marks[0]["markedAt"] is not None


def test_a_second_write_to_the_same_day_raises_seq():
    d = mongomock.MongoClient().db
    mark_order_day_dirty(d, ACC, datetime(2023, 11, 14, 22, 13, 30))
    mark_order_day_dirty(d, ACC, datetime(2023, 11, 14, 1, 0, 0))
    mark_order_day_dirty(d, ACC, datetime(2023, 11, 15, 0, 0, 0))      # midnight belongs to the new day
    got = {m["day"]: m["seq"] for m in d.order_aggregate_dirty.find({"accountId": ACC})}
    assert got == {"2023-11-14": 2, "2023-11-15": 1}


def test_a_measurement_with_no_stored_order_marks_the_whole_history_bucket():
    d = mongomock.MongoClient().db
    mark_order_day_dirty(d, ACC, None)
    assert [(m["day"], m["seq"]) for m in d.order_aggregate_dirty.find({"accountId": ACC})] == [("null", 1)]


def test_a_failed_market_fetch_writes_no_mark():
    d = seeded()

    def down(symbol, start, end):
        raise ConnectionError("down")

    measure_account(d, ACC, down, NOW)
    assert d.order_aggregate_dirty.count_documents({}) == 0
