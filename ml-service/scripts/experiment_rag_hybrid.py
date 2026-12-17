"""Experiment (F01 B2): would vectors improve retrieval enough to pay for their memory? Not part of the service, not in requirements.

    python scripts/experiment_rag_hybrid.py     (needs `pip install model2vec`; downloads minishlab/potion-base-8M once)

Compares, on the committed question set (evals/rag_questions.py) and the committed public index: BM25 alone (what ships), vectors alone,
and BM25 + vectors fused by reciprocal rank fusion (Cormack, Clarke and Buettcher, SIGIR 2009: score = sum over lists of 1 / (60 + rank)).
A chunk is embedded as its title and sentences (`rag.index.doc_text`); similarity is the cosine of unit vectors. Prints one JSON object.
"""
from __future__ import annotations

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import numpy as np  # noqa: E402
from model2vec import StaticModel  # noqa: E402

from evals import rag_questions as Q  # noqa: E402
from evals.rag_retrieval import first_gold_rank, mrr, recall_at  # noqa: E402
from rag.index import doc_text, load_public_index  # noqa: E402

RRF_K = 60


def rrf(lists: list[list[str]]) -> list[str]:
    score: dict[str, float] = {}
    for lst in lists:
        for rank, cid in enumerate(lst, start=1):
            score[cid] = score.get(cid, 0.0) + 1.0 / (RRF_K + rank)
    return [c for c, _ in sorted(score.items(), key=lambda x: (-x[1], x[0]))]


def main() -> None:
    ix = load_public_index(fresh=True)
    chunks = ix.chunks()
    model = StaticModel.from_pretrained("minishlab/potion-base-8M")
    vecs = model.encode([doc_text(c) for c in chunks])
    vecs = vecs / np.maximum(np.linalg.norm(vecs, axis=1, keepdims=True), 1e-12)
    ids = [c.id for c in chunks]
    out: dict[str, list[int | None]] = {"bm25": [], "vectors": [], "hybrid_rrf": []}
    for q in Q.IN_SCOPE:
        b = [cid for cid, _ in ix.search(q["q"], 50)]
        qv = model.encode(q["q"])
        qv = qv / max(np.linalg.norm(qv), 1e-12)
        sims = vecs @ qv
        v = [ids[i] for i in sorted(range(len(ids)), key=lambda i: (-float(sims[i]), ids[i]))[:50]]
        gold = set(q["gold"])
        out["bm25"].append(first_gold_rank(b, gold))
        out["vectors"].append(first_gold_rank(v, gold))
        out["hybrid_rrf"].append(first_gold_rank(rrf([b, v]), gold))
    print(json.dumps({name: {"recallAt1": round(recall_at(r, 1), 4), "recallAt3": round(recall_at(r, 3), 4), "recallAt5": round(recall_at(r, 5), 4),
                             "mrr": round(mrr(r), 4)} for name, r in out.items()}, indent=2))


if __name__ == "__main__":
    main()
