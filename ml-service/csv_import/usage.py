"""Count a checked exchange export for the account, in the backend's `usage_counters` collection (one document per account, kind and UTC
day; the backend reads it for the onboarding checklist and the Usage page). Never raises: a counter must not break the check it counts.
Nothing from the file is stored, only the count."""
from __future__ import annotations

import os
import threading
from datetime import datetime, timezone

from config.demo_users import VALID_DEMO_USERS

_client = None
_lock = threading.Lock()


def _collection():
    """The shared collection, or None when the service has no database URI. The client is made once and kept."""
    global _client
    uri = os.getenv("MONGODB_URI", "").strip()
    if not uri:
        return None
    with _lock:
        if _client is None:
            from pymongo import MongoClient
            kwargs = {"serverSelectionTimeoutMS": 2000}
            if uri.startswith("mongodb+srv") or "tls=true" in uri.lower() or "ssl=true" in uri.lower():
                import certifi
                kwargs["tlsCAFile"] = certifi.where()
            _client = MongoClient(uri, **kwargs)
        return _client[os.getenv("MONGO_DB_NAME", "fillscore")]["usage_counters"]


def record_export_check(account_id: str, now: datetime | None = None, collection=None) -> None:
    if not account_id or account_id in VALID_DEMO_USERS:
        return
    try:
        coll = collection if collection is not None else _collection()
        if coll is None:
            return
        day = (now or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m-%d")
        coll.update_one({"accountId": account_id, "kind": "exportCheck", "day": day}, {"$inc": {"count": 1}}, upsert=True)
    except Exception as e:      # the class only: nothing about the account or the file is logged
        print(f"[usage] export check not counted type={type(e).__name__}")


def record_export_check_async(account_id: str) -> None:
    """Count in a background thread, so a slow or absent store never delays the answer to the user."""
    threading.Thread(target=record_export_check, args=(account_id,), daemon=True).start()
