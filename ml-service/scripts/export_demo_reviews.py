"""Write the two ml-service answers the site stores for the demo, so its pages work while this service is asleep:

  frontend/app/lib/demo/answers/reviews.json       the recorded AI review of each demo account, as the stream's events
  frontend/app/lib/demo/answers/sample-check.json  the check of the committed sample file (`csv_import.sample.run_sample`)

A review is the committed recorded run (`demo_runs/<demo>.json`, never edited) replayed through the service's own code: the same events in the
same order as POST /ml/agents/council/stream sends for a demo account (agents.council_service.council_flow). The packets come from the
committed demo files instead of the database. Their hashes are not compared here (the stored rows carry database ids the files lack);
tests/test_export_demo_reviews.py compares the result instead.

No network, no database, no model call.
    cd ml-service && .venv/bin/python scripts/export_demo_reviews.py           # write
    cd ml-service && .venv/bin/python scripts/export_demo_reviews.py --check   # fail when a stored answer differs
"""
from __future__ import annotations

import asyncio
import datetime
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from agents.council_service import _as_cached, _replay  # noqa: E402
from agents.metrics.loader import build_all_packets, normalise_trade_doc  # noqa: E402
from agents.render import packet_ctx  # noqa: E402
from config.demo_users import VALID_DEMO_USERS  # noqa: E402
from csv_import.sample import run_sample  # noqa: E402

OUT = ROOT.parent / "frontend" / "app" / "lib" / "demo" / "answers"


def review_events(account: str) -> list[dict]:
    """The events of one demo account's recorded run, as {event, data}."""
    run = json.loads((ROOT / "demo_runs" / f"{account}.json").read_text(encoding="utf-8"))
    symbol, recorded = run["symbol"], run["council_result"]
    files = ROOT / "demo_v2" / "out" / account
    raw = json.loads((files / "trades.json").read_text(encoding="utf-8"))
    measured = json.loads((files / "order_measurements.json").read_text(encoding="utf-8"))

    def trade(t: dict) -> dict:
        return normalise_trade_doc({**t, "executedAt": datetime.datetime.fromisoformat(t["executedAt"].replace("Z", "+00:00"))})

    trades = sorted((trade(t) for t in raw if t["symbol"] == symbol), key=lambda t: t["executedAt"])
    ms = sorted(({k: m.get(k) for k in ("orderId", "shortfall", "unmeasuredReason")} for m in measured if m.get("symbol") == symbol),
                key=lambda m: m["orderId"])
    ctx = packet_ctx(*build_all_packets(trades, account, symbol, ms), trades)
    result = _as_cached(recorded, recorded.get("run_id"), demo=True)
    if result is None:
        raise SystemExit(f"{account}: the service would not serve this recorded run")
    events = [{"event": "scope", "data": {"scope": {"symbol": symbol, "symbolFills": len(trades), "accountFills": len(raw)}}}]

    async def keep(name: str, data: dict) -> None:
        events.append({"event": name, "data": data})

    asyncio.run(_replay(result, keep, ctx=ctx))
    return events


def answers() -> dict[str, object]:
    return {
        "reviews.json": {account: review_events(account) for account in sorted(VALID_DEMO_USERS)},
        "sample-check.json": run_sample(),
    }


def text(doc: object) -> str:
    return json.dumps(doc, indent=1, ensure_ascii=False) + "\n"


def differing(directory: pathlib.Path = OUT) -> list[str]:
    """The stored files that are missing or differ from what the code gives now."""
    return [name for name, doc in answers().items()
            if not (directory / name).is_file() or json.loads((directory / name).read_text(encoding="utf-8")) != json.loads(text(doc))]


if __name__ == "__main__":
    if "--check" in sys.argv:
        bad = differing()
        print("stored answers differ: " + ", ".join(bad) if bad else "stored answers equal what the code gives")
        raise SystemExit(1 if bad else 0)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, doc in answers().items():
        (OUT / name).write_text(text(doc), encoding="utf-8")
        print(f"wrote {name}")
