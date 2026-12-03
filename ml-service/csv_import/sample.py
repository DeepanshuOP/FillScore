"""The sample broker file of "Try the sample file" (A5, orders of 2026-11-23).

`sample/kraken_sample.csv` is committed: 24 synthetic Kraken Trades rows (XBT/USD, market, taker) whose times and prices are real
Binance BTCUSDT aggTrades prints of 2026-09-02 to 2026-09-05 (the first print at or after :13 of the minutes :07, :24 and :41 of two hours
on each day; quantities are made up; the fee is 0.1% of cost). The fills are synthetic and the prices are real, and the result says so.
The check is `csv_import.service.run_check`, the same code a user's file goes through. Its public trades are not fetched: they are the
windows recorded once in `sample/public_trades.json` (`fixture_source`), so the sample makes no exchange call and the market-data gate
and pauses do not apply to it. Nothing is stored; the file is a constant of the code, so there is no upload and nothing of a user's to log.
"""
from __future__ import annotations

import json
from pathlib import Path

from csv_import.service import run_check
from measure.data.aggtrades import AggTradeWindow, MarketDataRef

SAMPLE_LABEL = "Sample file: synthetic fills, real prices"
SAMPLE_PATH = Path(__file__).resolve().parent / "sample" / "kraken_sample.csv"
SAMPLE_SHA256 = "a4cf849c5667e536bb45657ae0a5956f970729b1d1f345c0e437d10e15c24448"
# The public trades the check reads for these 24 fills, recorded once from the public endpoint (scripts/record_sample_fixture.py), so the
# sample check makes no exchange call: a pause or a ban on our requests cannot stop it (live-site fixes, step 1, 2026-12-03).
FIXTURE_PATH = Path(__file__).resolve().parent / "sample" / "public_trades.json"


def sample_csv() -> str:
    return SAMPLE_PATH.read_text(encoding="utf-8")


def fixture_source():
    """A market-data source (`measure.service.MarketSource`) that answers from the recorded windows. It builds each window the way
    `measure.data.rest.fetch_window` builds one from the endpoint's rows (same arrays, same reference with the same hash, same request weight).
    A window it does not hold raises KeyError: it never answers an empty window, which the check would read as "no trades"."""
    data = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    windows = {(w["symbol"], w["start_ms"], w["end_ms"]): w for w in data["windows"]}

    def source(symbol: str, start_ms: int, end_ms: int) -> AggTradeWindow:
        w = windows[(symbol, start_ms, end_ms)]
        ref = MarketDataRef(data["source"], data["dataset"], symbol, None, (start_ms, end_ms), w["sha256"])
        from measure.data.rest import WEIGHT_PER_CALL
        return AggTradeWindow.from_rows(symbol, [(a, float(p), float(q), int(t), bool(m)) for a, p, q, t, m in w["rows"]], [ref],
                                        request_weight=w["calls"] * WEIGHT_PER_CALL)
    return source


def run_sample(source=None) -> dict:
    result = run_check("kraken", sample_csv(), None, source if source is not None else fixture_source())
    result["sample"] = {"label": SAMPLE_LABEL, "sha256": SAMPLE_SHA256}
    return result
