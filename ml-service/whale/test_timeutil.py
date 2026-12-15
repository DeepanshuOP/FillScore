"""Audit 2026-12, F-04: pymongo returns a naive datetime for a stored date (it is UTC). `datetime.timestamp()` reads a naive value as the
machine's LOCAL time, so a laptop in UTC+05:30 centred the whale window 5.5 hours away from the fill.

Hand arithmetic: 2024-01-10 12:00:00 UTC
  = 2024-01-01 00:00:00 UTC (1704067200 s) + 9 days x 86400 s (777600) + 12 h x 3600 s (43200) = 1704888000 s = 1704888000000 ms.
"""
import os
import time
from datetime import datetime, timedelta, timezone

import pytest

from whale.timeutil import executed_at_ms

EXPECTED_MS = 1704888000000


@pytest.fixture
def tz_kolkata():
    old = os.environ.get("TZ")
    os.environ["TZ"] = "Asia/Kolkata"  # UTC+05:30
    time.tzset()
    yield
    if old is None:
        os.environ.pop("TZ", None)
    else:
        os.environ["TZ"] = old
    time.tzset()


def test_naive_datetime_is_read_as_utc_whatever_the_machine_zone(tz_kolkata):
    naive = datetime(2024, 1, 10, 12, 0, 0)
    # the old expression gives a different instant here (12:00 local = 06:30 UTC): the test would prove nothing otherwise
    assert int(naive.timestamp() * 1000) == EXPECTED_MS - 19_800_000
    assert executed_at_ms(naive) == EXPECTED_MS


def test_aware_datetime_keeps_its_own_instant(tz_kolkata):
    ist = timezone(timedelta(hours=5, minutes=30))
    assert executed_at_ms(datetime(2024, 1, 10, 17, 30, 0, tzinfo=ist)) == EXPECTED_MS
    assert executed_at_ms(datetime(2024, 1, 10, 12, 0, 0, tzinfo=timezone.utc)) == EXPECTED_MS


def test_milliseconds_are_kept():
    assert executed_at_ms(datetime(2024, 1, 10, 12, 0, 0, 123000)) == EXPECTED_MS + 123
