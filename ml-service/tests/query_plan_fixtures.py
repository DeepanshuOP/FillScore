"""Hand-built orders for the F03 executor tests. Every expected figure in the tests is computed from THIS table by hand (arithmetic in the tests).

id   symbol   side type   status    createdAt (UTC)        notional  total  exec  fees   (bps)
o1   SOLUSDT  BUY  MARKET FILLED    2024-01-01 22:10        500       12.0   8.0   4.0
o2   SOLUSDT  BUY  MARKET FILLED    2024-01-01 23:30       2000        6.0   3.0   3.0
o3   SOLUSDT  SELL LIMIT  FILLED    2024-01-02 03:00        800        2.0  -1.0   3.0
o4   BTCUSDT  BUY  MARKET FILLED    2024-01-02 22:45      20000        9.0   5.0   4.0
o5   BTCUSDT  SELL LIMIT  FILLED    2024-01-03 10:00      50000        1.5   0.5   1.0
o6   BTCUSDT  BUY  LIMIT  CANCELED  2024-01-03 11:00       5000        4.0   2.0   2.0
o7   ETHUSDT  SELL MARKET FILLED    2024-01-04 22:00     150000       20.0  15.0   5.0
o8   ETHUSDT  BUY  LIMIT  FILLED    2024-01-04 09:00       3000        3.0   1.0   2.0
o9   SOLUSDT  BUY  MARKET FILLED    2024-01-05 05:59        900        7.0   4.0   3.0
o10  SOLUSDT  SELL MARKET FILLED    2024-01-05 23:59      12000       15.0  10.0   5.0
o11  ETHUSDT  BUY  MARKET FILLED    2024-01-06 00:00        400        5.0   3.0   2.0
o12  BTCUSDT  SELL MARKET FILLED    2024-01-06 12:00      60000       10.0   6.0   4.0
o13  SOLUSDT  BUY  LIMIT  FILLED    2024-01-06 13:00   (not measured: no fresh print)
o14  BTCUSDT  BUY  MARKET FILLED    2024-01-07 22:30   (not measured: no fresh print)
"""
from __future__ import annotations

import datetime as dt

NOW = dt.datetime(2024, 2, 1, tzinfo=dt.timezone.utc)
NO_PRINT = "no fresh print before the order's arrival time"

_TABLE = [
    ("o1", "SOLUSDT", "BUY", "MARKET", "FILLED", "2024-01-01T22:10:00Z", 500.0, 12.0, 8.0, 4.0),
    ("o2", "SOLUSDT", "BUY", "MARKET", "FILLED", "2024-01-01T23:30:00Z", 2000.0, 6.0, 3.0, 3.0),
    ("o3", "SOLUSDT", "SELL", "LIMIT", "FILLED", "2024-01-02T03:00:00Z", 800.0, 2.0, -1.0, 3.0),
    ("o4", "BTCUSDT", "BUY", "MARKET", "FILLED", "2024-01-02T22:45:00Z", 20000.0, 9.0, 5.0, 4.0),
    ("o5", "BTCUSDT", "SELL", "LIMIT", "FILLED", "2024-01-03T10:00:00Z", 50000.0, 1.5, 0.5, 1.0),
    ("o6", "BTCUSDT", "BUY", "LIMIT", "CANCELED", "2024-01-03T11:00:00Z", 5000.0, 4.0, 2.0, 2.0),
    ("o7", "ETHUSDT", "SELL", "MARKET", "FILLED", "2024-01-04T22:00:00Z", 150000.0, 20.0, 15.0, 5.0),
    ("o8", "ETHUSDT", "BUY", "LIMIT", "FILLED", "2024-01-04T09:00:00Z", 3000.0, 3.0, 1.0, 2.0),
    ("o9", "SOLUSDT", "BUY", "MARKET", "FILLED", "2024-01-05T05:59:00Z", 900.0, 7.0, 4.0, 3.0),
    ("o10", "SOLUSDT", "SELL", "MARKET", "FILLED", "2024-01-05T23:59:00Z", 12000.0, 15.0, 10.0, 5.0),
    ("o11", "ETHUSDT", "BUY", "MARKET", "FILLED", "2024-01-06T00:00:00Z", 400.0, 5.0, 3.0, 2.0),
    ("o12", "BTCUSDT", "SELL", "MARKET", "FILLED", "2024-01-06T12:00:00Z", 60000.0, 10.0, 6.0, 4.0),
]


def row(oid, symbol, side, otype, status, created, notional, total, exe, fees):
    return {"orderId": oid, "symbol": symbol, "side": side, "orderType": otype, "status": status, "createdAt": created,
            "shortfall": {"totalBps": total, "executionBps": exe, "feesBps": fees, "intendedNotional": notional}, "unmeasuredReason": None}


def unmeasured(oid, symbol, side, otype, created):
    return {"orderId": oid, "symbol": symbol, "side": side, "orderType": otype, "status": "FILLED", "createdAt": created,
            "shortfall": None, "unmeasuredReason": NO_PRINT}


def fixture_rows() -> list[dict]:
    rows = [row(*t) for t in _TABLE]
    # half of the times arrive as datetimes, half as ISO strings: both are accepted
    for r in rows[::2]:
        r["createdAt"] = dt.datetime.fromisoformat(r["createdAt"].replace("Z", "+00:00"))
    rows.append(unmeasured("o13", "SOLUSDT", "BUY", "LIMIT", "2024-01-06T13:00:00Z"))
    rows.append(unmeasured("o14", "BTCUSDT", "BUY", "MARKET", "2024-01-07T22:30:00Z"))
    return rows
