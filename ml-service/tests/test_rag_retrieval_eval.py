"""evals/rag_retrieval.py: recall@k and MRR of the public retrieval on the committed question set (order 2026-12-17, B2)."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from evals import rag_questions as Q
from evals import rag_retrieval as R
from rag.index import load_public_index

ML = Path(__file__).resolve().parents[1]


# Hand values. Ranks of the first gold chunk for four questions: 1, 3, not retrieved, 6 (k = 5 cuts rank 6).
#   recall@5 = questions with rank <= 5 / questions = 2 / 4 = 0.5;  recall@1 = 1 / 4 = 0.25
#   MRR = (1/1 + 1/3 + 0 + 0) / 4 = 1.3333 / 4 = 0.33333  (a rank beyond the cut-off adds nothing)
def test_recall_and_mrr_by_hand():
    ranks = [1, 3, None, 6]
    assert R.recall_at(ranks, 5) == 0.5 and R.recall_at(ranks, 1) == 0.25
    assert abs(R.mrr(ranks, cutoff=5) - 0.3333333333) < 1e-9


def test_first_gold_rank_is_the_position_of_the_best_gold_chunk():
    assert R.first_gold_rank(["a", "b", "c", "d"], {"c", "z"}) == 3
    assert R.first_gold_rank(["a", "b"], {"z"}) is None
    assert R.first_gold_rank([], {"a"}) is None


def test_the_question_set_is_sound():
    ids = [q["id"] for q in Q.IN_SCOPE + Q.OUT_OF_SCOPE]
    assert len(ids) == len(set(ids))
    assert len(Q.IN_SCOPE) >= 30 and len(Q.OUT_OF_SCOPE) >= 8
    known = {c.id for c in load_public_index().chunks()}
    for q in Q.IN_SCOPE:
        assert q["gold"] and set(q["gold"]) <= known, q["id"]               # every gold id is a chunk of the committed index
    assert {q["kind"] for q in Q.OUT_OF_SCOPE} >= {"advice", "prediction", "unrelated"}


def test_the_held_out_set_is_sound():
    # orders of 2026-12-18, 0.3: 15 in-scope questions written after the method was fixed and committed before retrieval was run on them
    assert len(Q.HELD_OUT) == 15
    ids = [q["id"] for q in Q.HELD_OUT]
    assert len(ids) == len(set(ids)) and not set(ids) & {q["id"] for q in Q.IN_SCOPE + Q.OUT_OF_SCOPE}
    seen = {q["q"].strip().lower() for q in Q.IN_SCOPE}
    assert not seen & {q["q"].strip().lower() for q in Q.HELD_OUT}
    known = {c.id for c in load_public_index().chunks()}
    for q in Q.HELD_OUT:
        assert q["gold"] and set(q["gold"]) <= known, q["id"]


def test_the_result_file_scores_the_held_out_questions_apart_from_the_original_ones():
    doc = json.loads((ML / "evals" / "results" / "rag_retrieval.json").read_text())
    held = doc["heldOut"]
    assert held["questions"] == 15 and [r["id"] for r in held["rows"]] == [q["id"] for q in Q.HELD_OUT]
    # the two groups are scored separately: each figure is recomputed from that group's own ranks
    for group in (doc, held):
        ranks = [r["rank"] for r in group["rows"]]
        assert len(ranks) == group["questions"]
        assert group["recallAt5"] == round(R.recall_at(ranks, 5), 6) and group["mrr"] == round(R.mrr(ranks), 6)
        assert group["missed"] == [r["id"] for r in group["rows"] if r["rank"] is None or r["rank"] > 5]
    assert doc["questions"] == 38 and all(r["id"].startswith("q") for r in doc["rows"])


def test_the_result_file_is_what_the_command_computes():
    # `python -m evals.rag_retrieval --check` (CI): offline, no clock, no network, no model.
    r = subprocess.run([sys.executable, "-m", "evals.rag_retrieval", "--check"], cwd=ML, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_the_result_file_states_what_it_measured():
    doc = json.loads((ML / "evals" / "results" / "rag_retrieval.json").read_text())
    assert doc["retrieval"] == "bm25" and doc["questions"] == len(Q.IN_SCOPE) and doc["k"] == 5
    assert 0.0 <= doc["recallAt5"] <= 1.0 and 0.0 <= doc["mrr"] <= 1.0
    assert doc["rows"] and all({"id", "question", "gold", "rank"} <= set(r) for r in doc["rows"])
    assert len(doc["indexSha256"]) == 64
