"""rag/index.py: the committed public index is rebuildable byte for byte (order 2026-12-17, B1)."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from rag import index as rindex

ML = Path(__file__).resolve().parents[1]


def test_the_index_bytes_are_the_same_on_every_build():
    a = rindex.build_bytes()
    b = rindex.build_bytes()
    assert a == b and a.endswith(b"\n")
    doc = json.loads(a)
    assert doc["version"] == rindex.INDEX_FORMAT and doc["chunks"] and doc["bm25"]["ids"] == [c["id"] for c in doc["chunks"]]


def test_the_committed_index_equals_a_fresh_build():
    # The check CI runs: `python -m rag.build_index --check`. A changed source, chunker or sentence filter makes the committed file stale.
    assert rindex.INDEX_PATH.read_bytes() == rindex.build_bytes(), "run `python -m rag.build_index` and commit rag/public_index.json"


def test_the_check_command_exits_0_when_current_and_1_when_stale(tmp_path):
    ok = subprocess.run([sys.executable, "-m", "rag.build_index", "--check"], cwd=ML, capture_output=True, text=True)
    assert ok.returncode == 0, ok.stdout + ok.stderr
    stale = tmp_path / "stale.json"
    stale.write_text("{}\n")
    bad = subprocess.run([sys.executable, "-m", "rag.build_index", "--check", "--path", str(stale)], cwd=ML, capture_output=True, text=True)
    assert bad.returncode == 1 and "stale" in (bad.stdout + bad.stderr).lower()


def test_loading_the_index_gives_chunks_by_id_and_a_ranking():
    ix = rindex.load_public_index()
    c = ix.chunk("methodology:metric/fill.effective_half_spread_bps")
    assert c.path == "frontend/app/methodology/methodology.json" and c.sentences[0].startswith("D x (fill - mid)")
    hits = ix.search("what is the effective half spread of a fill", 3)
    # The chunk that defines it is chosen by hand. A smoke test, not the quality measure: the eq_ratio chunk repeats the same words and ranks
    # first for this wording (the recall and rank figures are in evals/results/rag_retrieval.json).
    assert "methodology:metric/fill.effective_half_spread_bps" in [h for h, _ in hits]
    assert ix.chunk("no:such") is None


def test_the_index_records_the_hash_of_every_source_it_was_built_from():
    doc = json.loads(rindex.INDEX_PATH.read_bytes())
    assert len(doc["meta"]["sources"]) >= 10
    assert all(len(h) == 64 for h in doc["meta"]["sources"].values())
    assert "excluded" in doc["meta"]
