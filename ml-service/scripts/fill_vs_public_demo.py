"""Every demo fill against the public trades, computed offline from the committed stored prints (orders of 2026-12-03, step 4).

    cd ml-service && .venv/bin/python scripts/fill_vs_public_demo.py           # write the artifacts
    cd ml-service && .venv/bin/python scripts/fill_vs_public_demo.py --check   # recompute and compare, change nothing

Reads demo_v2/out/<demo>/{trades.json,prints.json} (both committed; the prints were cut from the checksummed Binance daily files by
scripts/cut_demo_prints.py) and applies measure.fill_vs_public.fill_vs_public to each fill with the prints of its order's window. Writes
demo_v2/out/<demo>/fill_vs_public.json and the backend copy backend/src/data/demoFillVsPublic.ts (the deployed image holds only backend/).
No network, no MongoDB: Atlas is never touched. A fill whose order has no stored window, a window of another symbol, or a hole in the ids of a
window that was not cut stops the run (nothing is skipped silently). A window the cut truncated (the 60 prints nearest the fills) skips ids
by construction: its fills are computed without the id check, and its coverage is a lower bound (LOG §AN).
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from measure.data.aggtrades import AggTradeWindow  # noqa: E402
from measure.fill_vs_public import METHOD_VERSION, REASON_ONE_SIDE, fill_vs_public  # noqa: E402

OUT = ROOT / "demo_v2" / "out"
BACKEND_DST = ROOT.parent / "backend" / "src" / "data" / "demoFillVsPublic.ts"
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
RULE = ("mean of the last buyer-initiated and the last seller-initiated public print strictly before the fill, each at most 5 s older; "
        "bps = side x (fill - mid) / mid x 10,000, positive = worse than the mid")


def _ms(iso: str) -> int:
    return (datetime.fromisoformat(iso.replace("Z", "+00:00")) - _EPOCH) // timedelta(milliseconds=1)


def compute_demo(demo_dir: Path) -> dict:
    """{methodVersion, rule, coverage, fills: {tradeId: {bps, mid, side, reason}}} for one demo folder."""
    demo_dir = Path(demo_dir)
    trades = json.loads((demo_dir / "trades.json").read_text())
    windows = json.loads((demo_dir / "prints.json").read_text())["windows"]
    built: dict[str, tuple[AggTradeWindow, bool]] = {}
    fills: dict[str, dict] = {}
    reasons: dict[str, int] = {}
    for t in trades:
        oid = t["orderId"]
        w = windows.get(oid)
        if w is None:
            raise ValueError(f"fill {t['tradeId']}: order {oid} has no stored print window")
        if w["symbol"] != t["symbol"]:
            raise ValueError(f"fill {t['tradeId']}: symbol {t['symbol']} differs from its window's symbol {w['symbol']}")
        if oid not in built:
            rows = [(r[0], r[2], r[3], r[1], bool(r[4])) for r in w["prints"]]       # row = [aggId, ts, price, qty, isBuyerMaker]
            built[oid] = (AggTradeWindow.from_rows(w["symbol"], rows), bool(w["truncated"]))
        win, truncated = built[oid]
        side = 1 if t["side"] == "BUY" else -1
        r = fill_vs_public(side, float(t["executionPrice"]), _ms(t["executedAt"]), win, check_ids=not truncated)
        fills[str(t["tradeId"])] = {"bps": r["bps"], "mid": r["mid"], "side": r["side"], "reason": r["reason"]}
        if r["reason"]:
            reasons[r["reason"]] = reasons.get(r["reason"], 0) + 1
    covered = sum(1 for f in fills.values() if f["bps"] is not None)
    return {"version": 1, "methodVersion": METHOD_VERSION, "rule": RULE, "computedBy": "ml-service/scripts/fill_vs_public_demo.py",
            "coverage": {"fills": len(fills), "covered": covered, "reasons": reasons}, "fills": fills}


def render(doc: dict) -> str:
    return json.dumps(doc, sort_keys=True, separators=(",", ":"))


_TS_HEADER = """/**
 * Each demo fill against the public trades (orders of 2026-12-03, step 4), copied from ml-service/demo_v2/out/<demo>/fill_vs_public.json
 * by ml-service/scripts/fill_vs_public_demo.py (computed offline from the stored prints with measure/fill_vs_public.py). The deployed
 * backend image holds only backend/, so the data is copied here. A test (services/__tests__/demoFillVsPublic.test.ts) fails when this copy
 * differs from the artifact. Never typed by hand.
 */
"""


def backend_ts_text(out_dir: Path) -> str:
    lines = [_TS_HEADER + "export const DEMO_FILL_VS_PUBLIC_JSON: Record<string, string> = {"]
    for d in sorted(p for p in Path(out_dir).iterdir() if (p / "fill_vs_public.json").is_file()):
        text = (d / "fill_vs_public.json").read_text().replace("\\", "\\\\").replace("'", "\\'")
        lines.append(f"    '{d.name}': '{text}',")
    lines.append("};")
    return "\n".join(lines) + "\n"


def _demos(out: Path) -> list[Path]:
    return sorted(p for p in Path(out).iterdir() if (p / "trades.json").is_file() and (p / "prints.json").is_file())


def check(out: Path, write_backend: Path | None = BACKEND_DST) -> list[str]:
    """Problems found: an artifact that is missing or differs from the recomputation, or a backend copy that differs. Writes nothing."""
    problems = []
    for d in _demos(out):
        want = render(compute_demo(d))
        f = d / "fill_vs_public.json"
        if not f.is_file():
            problems.append(f"{d.name}: fill_vs_public.json is missing")
        elif f.read_text() != want:
            problems.append(f"{d.name}: fill_vs_public.json differs from the recomputation of trades.json and prints.json")
    if write_backend is not None and not problems:
        if not write_backend.is_file() or write_backend.read_text() != backend_ts_text(out):
            problems.append(f"{write_backend.name} differs from the artifacts")
    return problems


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--out", default=str(OUT))
    p.add_argument("--check", action="store_true", help="recompute and compare with the committed files; write nothing")
    a = p.parse_args()
    out = Path(a.out)
    on_repo = out == OUT
    if a.check:
        problems = check(out, BACKEND_DST if on_repo else None)
        for d in _demos(out):
            c = json.loads(render(compute_demo(d)))["coverage"]
            print(f"{d.name}: {c['covered']} of {c['fills']} fills have public trades on both sides within 5 s ({100 * c['covered'] / c['fills']:.1f}%)")
        print("\n".join(problems) if problems else "fill_vs_public: committed artifacts equal the computation")
        return 1 if problems else 0
    for d in _demos(out):
        doc = compute_demo(d)
        (d / "fill_vs_public.json").write_text(render(doc))
        c = doc["coverage"]
        print(f"{d.name}: {c['covered']} of {c['fills']} ({100 * c['covered'] / c['fills']:.1f}%), reasons {c['reasons']}")
    if on_repo:
        BACKEND_DST.write_text(backend_ts_text(out))
        print(f"wrote {BACKEND_DST.relative_to(ROOT.parent)} ({BACKEND_DST.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
