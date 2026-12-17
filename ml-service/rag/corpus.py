"""The public corpus for "Ask the method" (F01 B1): the documents a visitor may ask about, as chunks of sentences.

Every sentence is either a sentence of a document (kept word for word, markup removed) or a sentence written by CODE from a value of a
committed data file (a version's weights, a score band). A sentence that holds advice, prediction or counterfactual wording is left out at
build time and counted. No trade, note, account or secret is read here: the per-user part is rag/notes.py and runs at query time only.
"""
from __future__ import annotations

import glob
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

from agents import claims
from rag.chunker import Chunk, chunk_markdown, split_sentences

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Source:
    slug: str
    path: str            # repository-relative; a glob for "scoring-version"
    kind: str
    skip: tuple[str, ...] = ()      # a chunk whose id contains one of these is left out (text another source already holds)


SOURCES: tuple[Source, ...] = (
    Source("methodology", "frontend/app/methodology/methodology.json", "methodology-json"),
    # Its "Metrics" section is the same text as methodology.json's metrics (both are generated from the code): kept once, from the JSON.
    Source("measurement", "docs/methodology/measurement-v1.0.0.md", "markdown-text-fences", skip=(":metrics/",)),
    Source("scoring-version", "ml-service/scoring_v2/versions/*.json", "scoring-version"),
    Source("expected-cost", "ml-service/expected_cost/versions/ec1.0.0.json", "expected-cost"),
    Source("changelog", "frontend/app/changelog/content/versions.json", "changelog-versions"),
    Source("product", "frontend/app/changelog/content/PRODUCT.md", "markdown"),
    Source("release-notes", "CHANGELOG.md", "markdown"),
    Source("ai", "docs/AI_ARCHITECTURE.md", "markdown"),
    Source("evaluation", "docs/EVALUATION.md", "markdown"),
    Source("mcp", "frontend/app/docs/content/mcp.md", "markdown"),
    Source("package", "frontend/app/docs/content/package.md", "markdown"),
)

_BAD = claims._rx(list(claims.ADVICE_TERMS) + list(claims.COUNTERFACTUAL_TERMS) + ["will", "predict", "predicts", "predicted", "prediction", "forecast", "forecasts"])


def sentence_ok(sentence: str) -> bool:
    """False for advice, counterfactual or prediction wording (the claim rules' lists, plus will/predict/forecast)."""
    return _BAD.search(sentence) is None


def _num(v: float) -> str:
    return f"{v:.4g}"


def _bands(bands: list) -> str:
    parts = [f"{b} from {_num(t)}" for t, b in bands]
    return ", ".join(parts[:-1]) + (" and " if len(parts) > 1 else "") + parts[-1]


def _join_and(items: list[str]) -> str:
    return ", ".join(items[:-1]) + (" and " if len(items) > 1 else "") + items[-1] if items else ""


def _chunk(slug: str, cid: str, path: str, title: str, sentences: list[str]) -> Chunk:
    return Chunk(id=f"{slug}:{cid}", source=slug, path=path, title=title, sentences=tuple(s for s in sentences if s))


def _methodology(src: Source, data: dict) -> list[Chunk]:
    out: list[Chunk] = []
    b = data.get("benchmarks") or {}
    if b:
        hs = [str(int(h)) for h in b.get("horizonsS", [])]
        sent = []
        if hs:
            sent.append(f"Realized spread and price impact are measured at horizons of {_join_and(hs)} seconds.")
        if "maxQuoteAgeMs" in b:
            sent.append(f"A quote older than {b['maxQuoteAgeMs']} ms is never used.")
        out.append(_chunk(src.slug, "benchmarks", src.path, "Benchmarks", sent))
    for m in data.get("metrics", []):
        sent = split_sentences(m.get("doc", ""))
        if m.get("unit"):
            sent.append(f"Its unit is {m['unit']}.")
        if m.get("inputs"):
            sent.append(f"Its inputs are {_join_and([str(i) for i in m['inputs']])}.")
        out.append(_chunk(src.slug, f"metric/{m['id']}", src.path, m["id"], sent))
    sc = data.get("scoring") or {}
    if sc.get("anchorRule"):
        out.append(_chunk(src.slug, "scoring/anchors", src.path, "Anchors", split_sentences(sc["anchorRule"])))
    if sc.get("bands"):
        out.append(_chunk(src.slug, "scoring/bands", src.path, "Score bands", [f"The score bands are {_bands(sc['bands'])}."]))
    for name in sorted(sc.get("components", {})):
        out.append(_chunk(src.slug, f"scoring/{name}", src.path, f"Component {name}", split_sentences(sc["components"][name])))
    return out


def _scoring_version(src: Source, path: str, d: dict) -> Chunk:
    v = d["id"]
    s: list[str] = []
    if d.get("weights"):
        s.append(f"Scoring {v} weights its components {_join_and([f'{k} {_num(x)}' for k, x in d['weights'].items()])}.")
    if "minFills" in d:
        s.append(f"Scoring {v} needs at least {d['minFills']} fills.")
    if d.get("bands"):
        s.append(f"Scoring {v} score bands are {_bands(d['bands'])}.")
    if d.get("decomposition"):
        s.append(f"Scoring {v} uses the decomposition {d['decomposition']}.")
    if d.get("spreadUnit"):
        s.append(f"Scoring {v} measures the spread on {d['spreadUnit']} units.")
    if "timingScored" in d:
        s.append(f"Scoring {v} {'scores' if d['timingScored'] else 'does not score'} timing.")
    return _chunk(src.slug, v, path, f"Scoring {v}", s)


def _expected_cost(src: Source, d: dict) -> list[Chunk]:
    df = d.get("definitions") or {}
    s: list[str] = []
    if df.get("model"):
        s.append(f"The expected-cost model reads: {df['model']}.")
    if df.get("unit"):
        s.append(f"The expected-cost model measures one {df['unit']}.")
    if "lookbackMinutes" in df:
        s.append(f"Each event is read with the previous {df['lookbackMinutes']} minutes of context.")
    if df.get("firstHour"):
        s.append(df["firstHour"][0].upper() + df["firstHour"][1:] + ".")
    if "alpha" in d:
        s.append(f"The expected-cost intervals use the alpha value {_num(d['alpha'])}.")
    return [_chunk(src.slug, d.get("id", "ec"), src.path, f"Expected cost {d.get('id', '')}".strip(), s)]


def _changelog(src: Source, rows: list[dict]) -> list[Chunk]:
    out = []
    for r in rows:
        s = [f"{r['title']} was published on {r['date']}."] + split_sentences(r.get("changed", ""))
        out.append(_chunk(src.slug, r["id"], src.path, r["title"], s))
    return out


def build_chunks(root: Path = ROOT, sources: tuple[Source, ...] | list[Source] = SOURCES) -> tuple[list[Chunk], dict]:
    """(chunks, meta). meta: `excluded` (sentences left out by the advice filter) and `sources` (path -> sha256 of the file, sorted)."""
    chunks: list[Chunk] = []
    hashes: dict[str, str] = {}
    excluded = 0
    for src in sources:
        if src.kind == "scoring-version":
            files = sorted(Path(p) for p in glob.glob(str(root / src.path)))
            if not files:
                raise FileNotFoundError(src.path)
            raw: list[Chunk] = []
            for f in files:
                rel = f.relative_to(root).as_posix()
                hashes[rel] = hashlib.sha256(f.read_bytes()).hexdigest()
                raw.append(_scoring_version(src, rel, json.loads(f.read_text(encoding="utf-8"))))
        else:
            f = root / src.path
            if not f.exists():
                raise FileNotFoundError(src.path)
            data = f.read_bytes()
            hashes[src.path] = hashlib.sha256(data).hexdigest()
            text = data.decode("utf-8")
            if src.kind == "methodology-json":
                raw = _methodology(src, json.loads(text))
            elif src.kind == "expected-cost":
                raw = _expected_cost(src, json.loads(text))
            elif src.kind == "changelog-versions":
                raw = _changelog(src, json.loads(text))
            elif src.kind in ("markdown", "markdown-text-fences"):
                raw = chunk_markdown(text, src.path, src.slug, text_fences=src.kind == "markdown-text-fences")
            else:
                raise ValueError(f"unknown source kind {src.kind!r}")
        for c in raw:
            if any(s in c.id for s in src.skip):
                continue
            kept =tuple(s for s in c.sentences if sentence_ok(s))
            excluded += len(c.sentences) - len(kept)
            if kept:
                chunks.append(Chunk(c.id, c.source, c.path, c.title, kept))
    return chunks, {"excluded": excluded, "sources": dict(sorted(hashes.items()))}
