"""Join an account's `orders` with its `order_measurements` into the rows the executor reads (F03). Pure; no database here.

The join key is (symbol, orderId): an order id is only unique per symbol. An order with no stored measurement gets `shortfall: None` and the
reason "no measurement stored": it is never given a zero. A measurement with no order row is not listed (its type, status and creation time are
unknown, so no filter could be applied honestly).
"""
from __future__ import annotations

NOT_STORED = "no measurement stored"
_KEYS = ("totalBps", "executionBps", "feesBps", "intendedNotional")


def join_rows(orders: list[dict], measurements: list[dict]) -> list[dict]:
    by_key = {(m.get("symbol"), str(m.get("orderId"))): m for m in measurements}
    rows = []
    for o in orders:
        m = by_key.get((o.get("symbol"), str(o.get("orderId"))))
        sf = (m or {}).get("shortfall")
        if m is None:
            reason = NOT_STORED
        else:
            reason = m.get("unmeasuredReason") or (sf or {}).get("totalReason")
        rows.append({"orderId": o.get("orderId"), "symbol": o.get("symbol"), "side": o.get("side"), "orderType": o.get("type"),
                     "status": o.get("status"), "createdAt": o.get("createdAt"),
                     "shortfall": {k: sf.get(k) for k in _KEYS} if isinstance(sf, dict) else None,
                     "unmeasuredReason": reason if not (isinstance(sf, dict) and sf.get("totalBps") is not None) else None})
    return rows
