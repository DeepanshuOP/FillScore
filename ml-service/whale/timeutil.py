"""Time helper shared by the whale scripts (audit 2026-12, F-04)."""
from __future__ import annotations

from datetime import datetime, timezone


def executed_at_ms(executed_at: datetime) -> int:
    """Epoch milliseconds of a stored `executedAt`.

    pymongo returns a naive datetime for a stored date, and the value is UTC. `datetime.timestamp()` would read a naive value as the
    machine's local time, so a naive value is marked as UTC first. An aware value keeps its own instant.
    """
    if executed_at.tzinfo is None:
        executed_at = executed_at.replace(tzinfo=timezone.utc)
    return int(executed_at.timestamp() * 1000)
