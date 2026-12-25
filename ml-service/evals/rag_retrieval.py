"""Retrieval quality of "Ask the method" on the committed questions (F01 B2). Offline and deterministic: no network, no model, no clock.

    python -m evals.rag_retrieval           writes evals/results/rag_retrieval.json and the /evals page's copy of it
    python -m evals.rag_retrieval --check   exits 1 when the committed file differs from what the index and questions produce

Retrieval is BM25 over the public index (rag/public_index.json). Vectors were measured and not shipped (docs/research/LOG.md, the
memory numbers in evals/results/rag_memory.json). recall@k = the share of questions whose first gold chunk is in the top k; MRR = the mean of
1 / rank of the first gold chunk (0 when it is beyond the cut-off).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from evals import rag_questions as Q  # noqa: E402
from rag.bm25 import B, K1  # noqa: E402
from rag.index import INDEX_PATH, load_public_index  # noqa: E402

RESULT_PATH = os.path.join(ROOT, "evals", "results", "rag_retrieval.json")
# The /evals page reads its own copy; frontend/app/evals/EvalsView.test.tsx fails when the two differ.
SITE_COPY = os.path.join(os.path.dirname(ROOT), "frontend", "app", "evals", "results", "rag_retrieval.json")
K = 5
QUESTIONS_DATE = "2026-12-17"      # typed on purpose: this file has no clock; the date is the one the question set was committed


def first_gold_rank(ranked_ids: list[str], gold: set[str]) -> int | None:
    for i, cid in enumerate(ranked_ids, start=1):
        if cid in gold:
            return i
    return None


def recall_at(ranks: list[int | None], k: int) -> float:
    return sum(1 for r in ranks if r is not None and r <= k) / len(ranks)


def mrr(ranks: list[int | None], cutoff: int = K) -> float:
    return sum(1 / r for r in ranks if r is not None and r <= cutoff) / len(ranks)


def score(ix, questions: list[dict]) -> dict:
    """recall@1/3/5, MRR, the missed ids and the per-question rows of one group of questions."""
    rows = []
    ranks: list[int | None] = []
    for q in questions:
        ranked = [cid for cid, _s in ix.search(q["q"], 50)]
        r = first_gold_rank(ranked, set(q["gold"]))
        ranks.append(r)
        rows.append({"id": q["id"], "question": q["q"], "gold": q["gold"], "rank": r, "top5": ranked[:K]})
    return {
        "questions": len(questions),
        "recallAt1": round(recall_at(ranks, 1), 6),
        "recallAt3": round(recall_at(ranks, 3), 6),
        "recallAt5": round(recall_at(ranks, K), 6),
        "mrr": round(mrr(ranks), 6),
        "missed": [r["id"] for r in rows if r["rank"] is None or r["rank"] > K],
        "rows": rows,
    }


def compute() -> dict:
    ix = load_public_index(fresh=True)
    original = score(ix, Q.IN_SCOPE)
    held = score(ix, Q.HELD_OUT)
    held["questionsSha256"] = hashlib.sha256(json.dumps(Q.HELD_OUT, sort_keys=True).encode()).hexdigest()
    qbytes = json.dumps([Q.IN_SCOPE, Q.OUT_OF_SCOPE], sort_keys=True).encode()
    return {
        "schema": 1,
        "id": "rag_retrieval",
        "title": "Ask the method: retrieval quality",
        "command": "python -m evals.rag_retrieval",
        "source": ["ml-service/evals/rag_questions.py", "ml-service/rag/public_index.json"],
        "date": QUESTIONS_DATE,
        "dateBasis": "the date the question set and the index were committed; the command is offline and deterministic and reads no clock",
        "caveats": [
            "The questions were written by hand before any run, and each names the chunks that answer it; a different chunk that also answers it counts as a miss.",
            "One change was made after the first run, a tokenizer fix so that a version written with and without its v matches: before it, recall at 5 was 0.92 and the mean reciprocal rank 0.76.",
            "The corpus is small, one language and written by the same author as the questions: the figures show that the method works on this corpus, not a general rate.",
            "The held-out questions were written and committed after the retrieval method was fixed and before retrieval was run on them. The original questions were seen while the tokenizer was fixed.",
            "The figures were computed again on 2026-12-24, after the MCP page was rewritten and its sections renamed, and on 2026-12-25, after its tool list and version were updated: the retrieval method and the questions did not change.",
        ],
        "retrieval": "bm25",
        "bm25": {"k1": K1, "b": B},
        "k": K,
        **original,
        "heldOut": held,
        "chunks": len(ix.chunks()),
        "indexSha256": hashlib.sha256(INDEX_PATH.read_bytes()).hexdigest(),
        "questionsSha256": hashlib.sha256(qbytes).hexdigest(),
    }


def render(doc: dict) -> str:
    return json.dumps(doc, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args(argv)
    text = render(compute())
    if args.check:
        have = open(RESULT_PATH, encoding="utf-8").read() if os.path.exists(RESULT_PATH) else ""
        if have != text:
            print("evals/results/rag_retrieval.json is stale: run `python -m evals.rag_retrieval` and commit it")
            return 1
        print("rag_retrieval.json is current")
        return 0
    for path in (RESULT_PATH, SITE_COPY):
        if os.path.isdir(os.path.dirname(path)):
            with open(path, "w", encoding="utf-8") as f:
                f.write(text)
    d = json.loads(text)
    print(f"wrote {RESULT_PATH}: {d['questions']} questions, recall@1 {d['recallAt1']}, recall@3 {d['recallAt3']}, recall@5 {d['recallAt5']}, MRR {d['mrr']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
