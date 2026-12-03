"""A checked exchange export is counted for the account (the backend's onboarding checklist and Usage page read the counter).

Hand values: one successful check on 2026-12-03 (UTC) writes one update to `usage_counters` with the filter
{accountId, kind: "exportCheck", day: "2026-12-03"} and {"$inc": {"count": 1}} with upsert. A demo account writes nothing; a service
without MONGODB_URI writes nothing; a failing store never raises (the counter must not break the check it counts).
"""
from datetime import datetime, timezone

from csv_import import usage


class FakeCollection:
    def __init__(self, fail=False):
        self.calls, self.fail = [], fail

    def update_one(self, flt, upd, upsert=False):
        if self.fail:
            raise RuntimeError("store down")
        self.calls.append((flt, upd, upsert))


NOW = datetime(2026, 12, 3, 10, 0, tzinfo=timezone.utc)


def test_one_check_is_one_increment_on_the_utc_day():
    c = FakeCollection()
    usage.record_export_check("acct-1", now=NOW, collection=c)
    assert c.calls == [({"accountId": "acct-1", "kind": "exportCheck", "day": "2026-12-03"}, {"$inc": {"count": 1}}, True)]


def test_a_demo_account_writes_nothing():
    c = FakeCollection()
    usage.record_export_check("demo-moderate", now=NOW, collection=c)
    assert c.calls == []


def test_a_failing_store_never_raises():
    usage.record_export_check("acct-1", now=NOW, collection=FakeCollection(fail=True))


def test_without_a_database_uri_nothing_is_written(monkeypatch):
    monkeypatch.delenv("MONGODB_URI", raising=False)
    usage.record_export_check("acct-1", now=NOW)   # no collection given and no URI: a quiet no-op, no connection attempt
