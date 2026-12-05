"""Dirty marks for the backend's order aggregates (order of 2026-12-05, phase A).

The backend stores one precomputed bucket per account and UTC day (backend/src/services/orderAggregates/store.ts). A measurement
written by this job changes the figures of the UTC day the order was PLACED, so the job marks that day in `order_aggregate_dirty`
right after it writes the measurement. Data first, mark second: a refresh that reads the mark then sees the measurement.

Mark document: {accountId, day 'YYYY-MM-DD' | 'null', seq, markedAt}. `seq` counts the writes, so the backend can tell that a write
landed after it read the mark (it deletes the mark only when seq is unchanged). The day 'null' is the whole-history bucket, which
holds measurements that follow no stored order. This module only writes marks; the backend reads and deletes them.
"""
from __future__ import annotations

from datetime import datetime, timezone


def _day_key(created_at: datetime | None) -> str:
    if created_at is None:
        return "null"
    if created_at.tzinfo is not None:
        created_at = created_at.astimezone(timezone.utc)
    return created_at.strftime("%Y-%m-%d")


def mark_order_day_dirty(db, account_id: str, created_at: datetime | None) -> None:
    """Mark the UTC day of an order's placement time (naive datetimes are UTC, as stored); None marks the whole-history bucket."""
    db.order_aggregate_dirty.update_one(
        {"accountId": account_id, "day": _day_key(created_at)},
        {"$inc": {"seq": 1}, "$set": {"markedAt": datetime.now(timezone.utc)}},
        upsert=True,
    )
