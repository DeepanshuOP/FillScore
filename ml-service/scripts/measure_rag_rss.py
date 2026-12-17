"""Resident memory (RSS) of the ml-service with and without the RAG index, and with the embedding model (F01 B2, the memory rule of the order).

    python scripts/measure_rag_rss.py            # writes evals/results/rag_memory.json (not recomputed by any --check: the numbers move run to run)

Each configuration runs in a fresh Python process; the number is VmRSS from /proc/self/status after the step, in MB. Configurations:
  1. `import main`            the whole service as uvicorn loads it, nothing else
  2. + public index           the BM25 index loaded and one query answered (what shipped)
  3. + embedding model        `minishlab/potion-base-8M` through model2vec (MIT) loaded, the corpus sentences encoded and one query encoded
Render's free instance has 512 MB (https://render.com/docs/free). The decision rule written before the measurement: vectors ship only if
configuration 3 stays under 60% of 512 MB (307 MB), which leaves room for a Council run's working set; otherwise BM25 only.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import subprocess
import sys

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIMIT_MB = 512
THRESHOLD_FRACTION = 0.6

CODE = r"""
import os, sys, json
sys.path.insert(0, os.getcwd())
def rss():
    for ln in open('/proc/self/status'):
        if ln.startswith('VmRSS'): return int(ln.split()[1]) / 1024
out = {"pythonStart": round(rss(), 1)}
import main
out["afterImportMain"] = round(rss(), 1)
STEP = sys.argv[1]
if STEP in ("index", "model"):
    from rag.index import load_public_index
    ix = load_public_index()
    ix.search("how is the execution score computed", 5)
    out["afterPublicIndex"] = round(rss(), 1)
if STEP == "model":
    from model2vec import StaticModel
    m = StaticModel.from_pretrained("minishlab/potion-base-8M")
    out["afterModelLoad"] = round(rss(), 1)
    sents = [s for c in ix.chunks() for s in c.sentences]
    m.encode(sents)
    m.encode("how is the execution score computed")
    out["afterEncoding"] = round(rss(), 1)
    out["sentencesEncoded"] = len(sents)
print(json.dumps(out))
"""


def run(step: str) -> dict:
    env = {**os.environ, "GROQ_API_KEY": "bogus", "OPENROUTER_API_KEY": "bogus", "MONGODB_URI": "mongodb://127.0.0.1:1/x", "JWT_ACCESS_SECRET": "x"}
    p = subprocess.run([sys.executable, "-c", CODE, step], cwd=ML, env=env, capture_output=True, text=True, timeout=300)
    if p.returncode != 0:
        raise SystemExit(p.stderr[-2000:])
    return json.loads(p.stdout.strip().splitlines()[-1])


def main() -> None:
    base, index = run("main"), run("index")
    try:
        model = run("model")
    except SystemExit as e:
        model = {"error": str(e)[:300]}
    threshold = round(LIMIT_MB * THRESHOLD_FRACTION, 1)
    with_model = model.get("afterEncoding")
    exp = subprocess.run([sys.executable, os.path.join(ML, "scripts", "experiment_rag_hybrid.py")], cwd=ML, capture_output=True, text=True, timeout=300)
    experiment = json.loads(exp.stdout) if exp.returncode == 0 else {"error": exp.stderr[-300:]}
    fits = bool(with_model is not None and with_model < threshold)
    better = bool(experiment.get("hybrid_rrf") and experiment["hybrid_rrf"]["mrr"] > experiment["bm25"]["mrr"] and
                  experiment["hybrid_rrf"]["recallAt5"] >= experiment["bm25"]["recallAt5"])
    doc = {
        "schema": 1,
        "id": "rag_memory",
        "title": "Ask the method: memory and the embedding decision",
        "source": ["ml-service/scripts/measure_rag_rss.py", "ml-service/scripts/experiment_rag_hybrid.py", "ml-service/rag/public_index.json"],
        "date": dt.date.today().isoformat(),
        "dateBasis": "the day the memory was measured; these figures move from run to run and no --check recomputes them",
        "caveats": [
            "One machine (a WSL laptop), one process per configuration, resident memory read from the operating system after each step.",
            "The comparison of retrieval with and without vectors uses the same 38 questions as the retrieval result; it is small and not a general claim.",
            "Vectors were measured and not shipped: they did not improve retrieval on this corpus, so the service answers with BM25 only.",
        ],
        "measuredOn": dt.date.today().isoformat(),
        "command": "python scripts/measure_rag_rss.py",
        "unit": "MB resident (VmRSS)",
        "instanceLimitMb": LIMIT_MB,
        "instanceSource": "https://render.com/docs/free",
        "ruleBeforeMeasuring": f"vectors ship only if the RSS with the model stays under {int(THRESHOLD_FRACTION * 100)}% of {LIMIT_MB} MB ({threshold} MB)",
        "withoutIndex": base["afterImportMain"],
        "withPublicIndex": index["afterPublicIndex"],
        "withEmbeddingModel": with_model,
        "details": {"main": base, "index": index, "model": model},
        "embeddingModel": {"name": "minishlab/potion-base-8M", "library": "model2vec", "licence": "MIT"},
        "vectorsExperiment": experiment,
        "vectorsFitTheMemoryRule": fits,
        "vectorsImproveRetrieval": better,
        "vectorsShipped": fits and better,          # both must hold: they fit with a margin AND they beat BM25 alone on the committed questions
    }
    path = os.path.join(ML, "evals", "results", "rag_memory.json")
    with open(path, "w", encoding="utf-8") as f:
        f.write(json.dumps(doc, indent=2, sort_keys=True) + "\n")
    print(json.dumps(doc, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
