"""Builds the design v7 tiles and manifest for one order and one day.

    cd ml-service && .venv/bin/python -m design_v7.build [--source-dir DIR] [--out DIR]

Reads: the day's BTCUSDT aggTrades zip (downloaded through measure.data.vision.load_day, which checks it against Binance's
published .CHECKSUM before it is cached), the demo account's stored files in demo_v2/out, and inputs/month_cost_by_day.json
(made by backend/src/designV7/monthCostByDay.ts). Writes tiles and manifest.json into the lab's tiles folder. No database, no
network except the download. Every figure in the manifest comes from `design_v7.figures` (the repo's measurement code).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import importlib
import json
import sys
from pathlib import Path

import numpy as np

from config.versions import MEASURE_VERSION
from measure.data import vision
from measure.data.aggtrades import AggTradeWindow
from measure.enrich_fill import HORIZONS_S, FillInput

from .density import Grid, bin_density, encode_density, price_ticks
from .figures import fee_figure, fmt_bps, fmt_money, fmt_price, fmt_usd, fmt_usd4, order_figures
from .prints import encode_prints

SYMBOL, DAY, ACCOUNT = "BTCUSDT", "2024-01-03", "demo-moderate"
ORDER_ID = "ord-moderate-BTCUSDT-425940"
TICK = 0.01
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]                                          # the repository
DEFAULT_OUT = ROOT / "frontend" / "app" / "design-lab" / "v7" / "tiles"
DEFAULT_SOURCE = ROOT / ".work" / "design-v7" / "source"
LIMIT_TOTAL, LIMIT_DAY = 1_500_000, 300_000
DAY_MS, HOUR_MS = 86_400_000, 3_600_000


def _ms(iso: str) -> int:
    return int(dt.datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)


def _clock(ms: int, frac: int = 0) -> str:
    t = dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc)
    return t.strftime("%H:%M:%S") + (f".{t.microsecond // 1000:03d}"[: 1 + frac] if frac else "")


def _sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def _load_fills(window: AggTradeWindow) -> list[FillInput]:
    trades = json.loads((ROOT / "ml-service/demo_v2/out" / ACCOUNT / "trades.json").read_text())
    rows = [t for t in trades if t["orderId"] == ORDER_ID]
    if not rows:
        raise SystemExit(f"order {ORDER_ID} not found in the demo trades")
    return [FillInput(t["tradeId"], SYMBOL, 1 if t["side"] == "BUY" else -1, float(t["executionPrice"]), float(t["quantity"]), _ms(t["executedAt"]))
            for t in rows]


def _checksum_line(source_dir: Path) -> str:
    f = source_dir / SYMBOL / f"{SYMBOL}-aggTrades-{DAY}.zip.CHECKSUM"
    if not f.exists():
        f.write_bytes(vision._urlopen(vision.day_url(SYMBOL, DAY) + ".CHECKSUM"))
    return f.read_text().strip()


def _view(window: AggTradeWindow, t0: int, t1: int, extra_prices: list[float]) -> dict:
    """The window of one zoom level: its time range and the price range of its own prints, padded by 6 percent."""
    s = window.between(t0, t1)
    tk = price_ticks(s.price)
    lo = min([int(tk.min())] + [int(round(p / TICK)) for p in extra_prices])
    hi = max([int(tk.max())] + [int(round(p / TICK)) for p in extra_prices])
    pad = max(int((hi - lo) * 0.06), 50)
    return {"t0Ms": t0, "t1Ms": t1, "pLoTicks": lo - pad, "pHiTicks": hi + pad, "prints": len(s)}


def _metrics_package():
    sys.path.insert(0, str(ROOT / "packages" / "fillscore-metrics"))
    try:
        for n in [n for n in sys.modules if n == "fillscore_metrics" or n.startswith("fillscore_metrics.")]:
            del sys.modules[n]
        return importlib.import_module("fillscore_metrics")
    finally:
        sys.path.remove(str(ROOT / "packages" / "fillscore-metrics"))


def _check_against_package(fills: list[FillInput], figs: dict) -> dict:
    pkg = _metrics_package()
    mid, qty = figs["quote"]["mid"], figs["qty"]
    wavg = lambda vals: sum(f.qty * v for f, v in zip(fills, vals)) / qty
    eff = [pkg.effective_half_spread_bps(f.side, f.price, mid) for f in fills]
    ok_eff = abs(wavg(eff) - figs["effective"]["bps"]) < 1e-9
    hs, ok_id = [], True
    for h, v in figs["horizons"].items():
        if v is None:
            continue
        m2 = v["laterMid"]["mid"]
        r = [pkg.realized_half_spread_bps(f.side, f.price, mid, m2) for f in fills]
        i = [pkg.price_impact_bps(f.side, mid, m2) for f in fills]
        for e, a, b in zip(eff, r, i):
            pkg.check_decomposition(e, a, b)
        ok_id = ok_id and abs(wavg(r) - v["realizedBps"]) < 1e-9 and abs(wavg(i) - v["impactBps"]) < 1e-9
        hs.append(h)
    return {"effective": bool(ok_eff), "horizons": hs, "identity": bool(ok_id)}


def _texts(figs: dict) -> dict:
    q = figs["quote"]
    t = {
        "fillTime": _clock(figs["tsMs"], 3), "qty": f"{figs['qty']:.6f}", "avgPrice": fmt_price(figs["avgPrice"], 2),
        "mid": fmt_price(q["mid"], 3), "ask": fmt_price(q["ask"]["price"]), "bid": fmt_price(q["bid"]["price"]),
        "askTime": _clock(q["ask"]["tsMs"], 3), "bidTime": _clock(q["bid"]["tsMs"], 3),
        "fills": [{"price": fmt_price(f["price"]), "qty": f"{f['qty']:.6f}"} for f in figs["fills"]],
        "effective": {"bps": fmt_bps(figs["effective"]["bps"]), "usd": fmt_usd(figs["effective"]["usd"]), "usd4": fmt_usd4(figs["effective"]["usd"])}, "horizons": {},
    }
    for h, v in figs["horizons"].items():
        if v is not None:
            t["horizons"][h] = {"laterMid": fmt_price(v["laterMid"]["mid"], 3), "realizedBps": fmt_bps(v["realizedBps"]), "impactBps": fmt_bps(v["impactBps"]),
                                "realizedUsd": fmt_usd(v["realizedUsd"]), "impactUsd": fmt_usd(v["impactUsd"]),
                                "realizedUsd4": fmt_usd4(v["realizedUsd"]), "impactUsd4": fmt_usd4(v["impactUsd"]), "at": _clock(figs["tsMs"] + int(h) * 1000, 3)}
    return t


def build(source_dir: Path, out: Path) -> dict:
    out.mkdir(parents=True, exist_ok=True)
    window = vision.load_day(SYMBOL, DAY, source_dir)               # downloads, checks the .CHECKSUM, caches only then
    if len(window.refs) != 1:
        raise SystemExit("expected one source file")
    ref = window.refs[0]
    t0 = _ms(f"{DAY}T00:00:00Z")
    if int(window.ts_ms[0]) < t0 or int(window.ts_ms[-1]) >= t0 + DAY_MS:
        raise SystemExit("the source file holds prints outside its UTC day")
    if not np.all(np.diff(window.agg_id) == 1):
        raise SystemExit("aggregate ids are not consecutive")
    fills = _load_fills(window)
    figs = order_figures(fills, window, TICK)
    if figs["effective"] is None:
        raise SystemExit("the order has no fresh mid")
    fill_ts, mid = figs["tsMs"], figs["quote"]["mid"]
    ref_ticks = int(round(mid / TICK))
    all_ticks = price_ticks(window.price)
    tiles: dict[str, dict] = {}
    files: dict[str, bytes] = {}

    def add(name: str, file: str, data: bytes, meta: dict) -> None:
        files[file] = data
        tiles[name] = {"file": file, "bytes": len(data), "sha256": _sha(data), **meta}

    # density tiles
    def density(name: str, file: str, a: int, b: int, dt_ms: int, dp_ticks: int) -> None:
        s = window.between(a, b)
        tk = price_ticks(s.price)
        p0 = (int(tk.min()) // dp_ticks) * dp_ticks
        grid = Grid(a, dt_ms, (b - a) // dt_ms, p0, dp_ticks, (int(tk.max()) - p0) // dp_ticks + 1)
        cells = bin_density(s, grid)
        add(name, file, encode_density(cells), {
            "kind": "density", "prints": len(s), "cells": int(len(cells.ti)),
            "grid": {"t0Ms": a, "dtMs": dt_ms, "nT": grid.n_t, "p0Ticks": p0, "dpTicks": dp_ticks, "nP": grid.n_p},
            "totals": {"buyN": int(cells.buy_n.sum()), "sellN": int(cells.sell_n.sum()), "buyVolUnits": int(cells.buy_vol.sum()), "sellVolUnits": int(cells.sell_vol.sum())},
            "units": "volume in whole units of 1e-5 BTC; price ticks of 0.01 USD"})

    density("day24h", "day24h.bin", t0, t0 + DAY_MS, 150_000, 1000)
    density("hour2h", "hour2h.bin", t0 + 12 * HOUR_MS, t0 + 14 * HOUR_MS, 15_000, 300)

    # raw print tiles
    def raw_prints(name: str, file: str, a: int, b: int) -> None:
        s = window.between(a, b)
        if len(s) == 0 or not np.all(np.diff(s.agg_id) == 1):
            raise SystemExit(f"{name}: empty or non-consecutive")
        add(name, file, encode_prints(s, a, ref_ticks), {
            "kind": "prints", "t0Ms": a, "t1Ms": b, "count": len(s), "refTicks": ref_ticks, "firstAggId": int(s.agg_id[0]), "lastAggId": int(s.agg_id[-1]),
            "format": "u32 count; time width; price width; time steps; relative price ticks; flag bytes (bucket*2 + buyer-initiated)"})

    raw_prints("prints1min", "prints1min.bin", fill_ts - 30_000, fill_ts + 30_000)
    raw_prints("prints10s", "prints10s.bin", fill_ts - 5_000, fill_ts + 5_000)
    raw_prints("act34", "act34.bin", fill_ts - 5_000, fill_ts + 300_000)

    # month
    month_src = json.loads((HERE / "inputs" / "month_cost_by_day.json").read_text())
    days = []
    for d in month_src["days"]:
        t = d["totalUsd"]
        days.append({**d, "totalText": fmt_money(t) if t is not None else None, "feesText": fmt_money(d["feesUsd"]) if d["feesUsd"] is not None else None,
                     "executionText": fmt_money(d["executionUsd"]) if d["executionUsd"] is not None else None})
    month = {"account": month_src["account"], "window": month_src["window"], "highlight": DAY, "days": days, "sources": month_src["sources"],
             "producedBy": month_src["producedBy"]}
    add("month", "month.json", (json.dumps(month, indent=1) + "\n").encode(), {"kind": "month", "days": len(days)})

    # zoom levels: window, own price range, tile
    pts = [figs["avgPrice"], mid, figs["quote"]["ask"]["price"], figs["quote"]["bid"]["price"]]
    later = [v["laterMid"]["mid"] for v in figs["horizons"].values() if v]
    spans = [("24h", "24 h", "day24h", t0, t0 + DAY_MS, []), ("1h", "1 h", "hour2h", fill_ts - HOUR_MS // 2, fill_ts + HOUR_MS // 2, pts),
             ("1m", "1 min", "prints1min", fill_ts - 30_000, fill_ts + 30_000, pts), ("10s", "10 s", "prints10s", fill_ts - 5_000, fill_ts + 5_000, pts),
             ("1s", "1 s", "prints10s", fill_ts - 500, fill_ts + 500, pts), ("5m", "+5 min", "act34", fill_ts - 5_000, fill_ts + 300_000, pts + later)]
    levels = []
    for lid, label, tile, a, b, extra in spans:
        v = _view(window, a, b, extra)
        v["windowText"] = f"{_clock(a, 3)} to {_clock(b, 3)} UTC" if lid != "24h" else "2024-01-03 00:00:00 to 24:00:00 UTC"
        levels.append({"id": lid, "label": label, "tile": tile, "kind": tiles[tile]["kind"], "view": v})
    levels.append({"id": "month", "label": "month", "tile": "month", "kind": "month", "view": None})

    stored = next(m for m in json.loads((ROOT / "ml-service/demo_v2/out" / ACCOUNT / "order_measurements.json").read_text()) if m["orderId"] == ORDER_ID)
    sf = stored["shortfall"]
    figs["text"] = _texts(figs)
    rows = [t for t in json.loads((ROOT / "ml-service/demo_v2/out" / ACCOUNT / "trades.json").read_text()) if t["orderId"] == ORDER_ID]
    figs["fee"] = fee_figure([float(t["feeUsd"]) for t in rows], [float(t["executionPrice"]) * float(t["quantity"]) for t in rows])   # v8: the stored fee, for the inspector's readout
    figs["text"]["fee"] = figs["fee"]["text"]
    total_bytes = sum(t["bytes"] for t in tiles.values())
    if total_bytes > LIMIT_TOTAL or tiles["day24h"]["bytes"] > LIMIT_DAY:
        raise SystemExit(f"over budget: total {total_bytes}, day24h {tiles['day24h']['bytes']}")
    manifest = {
        "version": 1, "measureVersion": MEASURE_VERSION, "provenance": f"Synthetic trader, real Binance prints of {DAY}", "account": ACCOUNT, "orderId": ORDER_ID,
        "source": {"url": vision.day_url(SYMBOL, DAY), "file": f"{SYMBOL}-aggTrades-{DAY}.zip", "sha256": ref.sha256, "checksumUrl": vision.day_url(SYMBOL, DAY) + ".CHECKSUM",
                   "checksumLine": _checksum_line(source_dir), "symbol": SYMBOL, "date": DAY, "prints": len(window), "firstAggId": int(window.agg_id[0]), "lastAggId": int(window.agg_id[-1]),
                   "dayLowTicks": int(all_ticks.min()), "dayHighTicks": int(all_ticks.max())},
        "levels": levels, "tiles": tiles, "figures": figs,
        "storedMeasurement": {"file": "ml-service/demo_v2/out/demo-moderate/order_measurements.json", "spreadBps": sf["spreadBps"], "feesBps": sf["feesBps"],
                              "totalBps": sf["totalBps"], "arrivalMid": stored["arrivalMid"], "intendedNotional": sf["intendedNotional"]},
        "checks": {"fillscoreMetrics": _check_against_package(fills, figs)},
        "budgets": {"totalBytes": total_bytes, "limitTotalBytes": LIMIT_TOTAL, "day24hBytes": tiles["day24h"]["bytes"], "limitDay24hBytes": LIMIT_DAY},
    }
    for f in out.glob("*"):
        if f.is_file():
            f.unlink()
    for name, data in files.items():
        (out / name).write_bytes(data)
    (out / "manifest.json").write_text(json.dumps(manifest, indent=1, sort_keys=True) + "\n")
    return manifest


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--source-dir", type=Path, default=DEFAULT_SOURCE)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    a = ap.parse_args()
    m = build(a.source_dir, a.out)
    print("tiles:", {k: v["bytes"] for k, v in m["tiles"].items()}, "total", m["budgets"]["totalBytes"])
    print("effective", m["figures"]["text"]["effective"], "checks", m["checks"])
