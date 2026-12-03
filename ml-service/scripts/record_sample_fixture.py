"""Record, once, the public trades the sample file's check reads (design v5 live-site fixes, step 1, 2026-12-03).

The sample check (`csv_import.sample.run_sample`) needs, for each of its 24 fills, the public aggregate trades of the 5 seconds before the
fill. Until now it fetched them from the exchange on every click, so a pause or a ban on our requests stopped a visitor from seeing the
sample. This script asks the same public endpoint (`measure.data.rest`, data-api.binance.vision, no key) for exactly the windows the check
plans (`plan_windows` over the same `Need`s `check_fills` builds), and stores the rows as returned (ids, price and quantity as strings,
timestamp, maker flag) with the window's `rows_sha256`, in `csv_import/sample/public_trades.json`. It writes only that file.

Run it by hand, once (it makes about 24 small public GET requests, request weight 4 each); it refuses to overwrite an existing fixture
unless --force is given, because a recorded fixture is only valid as the answer it was cut from.
    .venv/bin/python scripts/record_sample_fixture.py
`--verify` re-fetches every window and compares it with the stored rows (no write): the check that the fixture equals the REST answer.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from csv_import.kraken import parse_trades, reference_symbol          # noqa: E402
from csv_import.sample import FIXTURE_PATH, sample_csv                  # noqa: E402
from measure.benchmarks import MAX_QUOTE_AGE_MS                         # noqa: E402
from measure.data import rest                                           # noqa: E402
from measure.service import Need, plan_windows                          # noqa: E402


def planned_windows() -> list[tuple[str, int, int]]:
    """The windows `check_fills` asks its source for, in the order it asks."""
    needs = []
    for i, f in enumerate(parse_trades(sample_csv()).fills):
        symbol, _ = reference_symbol(f.base, f.quote)
        if symbol is not None:
            needs.append(Need(symbol, f.ts_ms - MAX_QUOTE_AGE_MS, f.ts_ms, i))
    return [(b.symbol, b.start_ms, b.end_ms) for b in plan_windows(needs)]


def fetch_rows(symbol: str, start_ms: int, end_ms: int) -> tuple[list[list], int]:
    """The rows `rest.fetch_window` keeps for this window, exactly as the endpoint returned them, and the number of requests it made."""
    pages: list[list[dict]] = []

    def recording(params: dict) -> list[dict]:
        page = rest.http_get_json(params)
        pages.append(page)
        return page

    rest.fetch_window(symbol, start_ms, end_ms, get_json=recording)
    rows = list(pages[0]) + [r for page in pages[1:] for r in page if r["T"] <= end_ms]
    return [[r["a"], r["p"], r["q"], r["T"], bool(r["m"])] for r in rows], len(pages)


def record() -> dict:
    windows = []
    for symbol, start, end in planned_windows():
        rows, calls = fetch_rows(symbol, start, end)
        canon = [{"a": a, "p": p, "q": q, "T": t, "m": m} for a, p, q, t, m in rows]
        windows.append({"symbol": symbol, "start_ms": start, "end_ms": end, "calls": calls, "sha256": rest.rows_sha256(canon), "rows": rows})
    return {"source": rest.SOURCE, "dataset": rest.DATASET, "recorded_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "note": "Rows as returned by the endpoint for the windows the sample check plans; see scripts/record_sample_fixture.py.", "windows": windows}


def verify() -> int:
    stored = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    bad = 0
    for w in stored["windows"]:
        rows, calls = fetch_rows(w["symbol"], w["start_ms"], w["end_ms"])
        same = rows == w["rows"] and calls == w["calls"]
        bad += 0 if same else 1
        print(f"{w['symbol']} {w['start_ms']}-{w['end_ms']}: {len(rows)} rows, {'equal' if same else 'DIFFERENT'}")
    print(f"{len(stored['windows'])} windows, {bad} different")
    return 1 if bad else 0


if __name__ == "__main__":
    if "--verify" in sys.argv:
        raise SystemExit(verify())
    if FIXTURE_PATH.exists() and "--force" not in sys.argv:
        raise SystemExit(f"{FIXTURE_PATH.name} exists: it is the recorded answer, not overwritten (use --verify, or --force to re-record)")
    data = record()
    FIXTURE_PATH.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"wrote {FIXTURE_PATH.name}: {len(data['windows'])} windows, {sum(len(w['rows']) for w in data['windows'])} rows")
