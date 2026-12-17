"""rag/corpus.py and rag/index.py: the public corpus, its sentence filter and the committed index (order 2026-12-17, B1).

Small fixtures carry hand-written expected values. The real corpus is checked by properties that do not depend on how many chunks it has.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from rag import corpus
from rag.chunker import normalize_for_match
from rag.corpus import Source, build_chunks

REPO = Path(__file__).resolve().parents[2]


def put(root: Path, rel: str, text: str) -> None:
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")


def test_methodology_json_becomes_chunks_whose_sentences_come_from_its_fields(tmp_path):
    put(tmp_path, "m.json", json.dumps({
        "benchmarks": {"horizonsS": [1, 15], "maxQuoteAgeMs": 5000},
        "metrics": [{"id": "a.b", "doc": "First sentence. Second one.", "unit": "bps", "inputs": ["x", "y"]}],
        "scoring": {"anchorRule": "Anchors rule text.", "bands": [[90.0, "A"], [75.0, "B"]], "components": {"fees": "Fee text here."}},
    }))
    chunks, meta = build_chunks(tmp_path, [Source("methodology", "m.json", "methodology-json")])
    got = {c.id: c.sentences for c in chunks}
    assert got == {
        "methodology:benchmarks": ("Realized spread and price impact are measured at horizons of 1 and 15 seconds.", "A quote older than 5000 ms is never used."),
        "methodology:metric/a.b": ("First sentence.", "Second one.", "Its unit is bps.", "Its inputs are x and y."),
        "methodology:scoring/anchors": ("Anchors rule text.",),
        "methodology:scoring/bands": ("The score bands are A from 90 and B from 75.",),
        "methodology:scoring/fees": ("Fee text here.",),
    }
    assert [c.id for c in chunks][0] == "methodology:benchmarks"             # benchmarks, metrics, anchors, bands, components
    assert {c.path for c in chunks} == {"m.json"} and meta["excluded"] == 0


def test_a_scoring_version_file_becomes_sentences_written_by_code_from_its_values(tmp_path):
    put(tmp_path, "versions/v9.9.9.json", json.dumps({
        "id": "v9.9.9", "weights": {"execution": 0.5, "fees": 0.5}, "minFills": 20, "bands": [[90.0, "A"], [75.0, "B"]],
        "decomposition": "implementation_shortfall", "spreadUnit": "taker_event", "timingScored": False}))
    chunks, _ = build_chunks(tmp_path, [Source("scoring-version", "versions/*.json", "scoring-version")])
    assert [(c.id, c.sentences) for c in chunks] == [("scoring-version:v9.9.9", (
        "Scoring v9.9.9 weights its components execution 0.5 and fees 0.5.",
        "Scoring v9.9.9 needs at least 20 fills.",
        "Scoring v9.9.9 score bands are A from 90 and B from 75.",
        "Scoring v9.9.9 uses the decomposition implementation_shortfall.",
        "Scoring v9.9.9 measures the spread on taker_event units.",
        "Scoring v9.9.9 does not score timing."))]


def test_changelog_entries_say_what_changed_in_the_files_own_words(tmp_path):
    put(tmp_path, "c.json", json.dumps([{"kind": "scoring", "id": "v1", "date": "2026-01-02", "title": "Scoring v1", "changed": "Changed this. And that."}]))
    chunks, _ = build_chunks(tmp_path, [Source("changelog", "c.json", "changelog-versions")])
    assert [(c.id, c.sentences) for c in chunks] == [("changelog:v1", ("Scoring v1 was published on 2026-01-02.", "Changed this.", "And that."))]


def test_a_sentence_with_advice_wording_is_left_out_and_counted(tmp_path):
    put(tmp_path, "d.md", "# Doc\nYou should trade more. The spread is measured in bps. Fees may be a recommendation. It will rise tomorrow.\n")
    chunks, meta = build_chunks(tmp_path, [Source("d", "d.md", "markdown")])
    assert [c.sentences for c in chunks] == [("The spread is measured in bps.",)]
    assert meta["excluded"] == 3                                               # "should", "recommendation", "will"


def test_a_skipped_chunk_is_left_out(tmp_path):
    put(tmp_path, "d.md", "# Doc\n## Metrics\n### One\nDuplicate text.\n## Other\nKept text.\n")
    chunks, _ = build_chunks(tmp_path, [Source("d", "d.md", "markdown", skip=(":metrics/",))])
    assert [c.id for c in chunks] == ["d:other"]


def test_an_unknown_source_kind_and_a_missing_file_are_errors_not_silence(tmp_path):
    put(tmp_path, "x.md", "# X\nA sentence.\n")
    with pytest.raises(ValueError):
        build_chunks(tmp_path, [Source("x", "x.md", "nonsense")])
    with pytest.raises(FileNotFoundError):
        build_chunks(tmp_path, [Source("x", "missing.md", "markdown")])


# ---- the real corpus ----

@pytest.fixture(scope="module")
def real():
    return build_chunks(REPO)


def test_real_ids_are_unique_and_every_path_exists(real):
    chunks, _ = real
    ids = [c.id for c in chunks]
    assert len(ids) == len(set(ids)) and len(ids) >= 60
    for c in chunks:
        assert c.sentences and (REPO / c.path).exists(), c.id
        assert re.fullmatch(r"[a-z0-9.-]+:[A-Za-z0-9._/~-]+", c.id), c.id


def test_real_markdown_sentences_are_found_in_their_source_file(real):
    chunks, _ = real
    cache: dict[str, str] = {}
    checked = 0
    for c in chunks:
        if not c.path.endswith(".md"):
            continue
        src = cache.setdefault(c.path, normalize_for_match((REPO / c.path).read_text(encoding="utf-8")))
        for s in c.sentences:
            assert normalize_for_match(s) in src, f"{c.id}: {s[:80]}"
            checked += 1
    assert checked > 100


def test_real_sentences_pass_the_advice_filter(real):
    chunks, _ = real
    for c in chunks:
        for s in c.sentences:
            assert corpus.sentence_ok(s), f"{c.id}: {s}"


def test_every_source_in_the_corpus_list_contributes_at_least_one_chunk(real):
    chunks, _ = real
    slugs = {c.source for c in chunks}
    assert slugs == {s.slug for s in corpus.SOURCES}


def test_the_corpus_holds_no_private_source():
    # F01 is a public corpus: no trade, note, account or environment file may be a source.
    for s in corpus.SOURCES:
        assert not re.search(r"(^|/)\.env|note|trade|account|\.work/", s.path, re.I), s.path
