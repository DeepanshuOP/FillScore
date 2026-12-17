"""The recorded live run of "Ask the method" and its figures (F01 B3). Offline: the figures are computed from the recorded files only.

    python -m evals.rag_answers           writes evals/results/rag_answers.json from evals/rag_runs/{runs,judge}.json
    python -m evals.rag_answers --check   exits 1 when the committed result differs from what the recorded files give

The recording itself is `scripts/record_rag_live.py` (live free-tier calls, capped, run once; its output is committed verbatim and never edited).
Figures: answer rate (in scope), the share of model answers that show a sentence of a gold chunk, the refusal rate on out-of-scope questions
(refused by rule, or no answer: not answered with a sentence), faithfulness (a shown sentence is the index's sentence at its ids: by
construction 100%, checked here), and a recorded relevance judgement made by a model (labels only: answers, partly, unrelated).
"""
from __future__ import annotations

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

RUNS_DIR = os.path.join(ROOT, "evals", "rag_runs")
RESULT_PATH = os.path.join(ROOT, "evals", "results", "rag_answers.json")


def _rate(n: int, d: int) -> float | None:
    return round(n / d, 6) if d else None


def summarize(runs: list[dict], known: dict[tuple[str, str], str]) -> dict:
    inn = [r for r in runs if r["scope"] == "in"]
    out = [r for r in runs if r["scope"] == "out"]
    ans = [r for r in inn if r["response"]["answered"]]
    by_model = [r for r in ans if not r["response"]["degraded"]]
    hit = [r for r in by_model if any(s["citation"]["chunkId"] in set(r["gold"]) for s in r["response"]["sentences"])]
    wrong = [r for r in out if r["response"]["answered"]]
    shown = [s for r in runs for s in r["response"]["sentences"]]
    verbatim = [s for s in shown if known.get((s["citation"]["chunkId"], s["citation"]["sentenceId"])) == s["text"]]
    refused = [r for r in out if r["response"]["refused"]]
    return {
        "inScope": {"questions": len(inn), "answered": len(ans), "answeredByModel": len(by_model), "degraded": len(ans) - len(by_model),
                    "noAnswer": len(inn) - len(ans), "answerRate": _rate(len(ans), len(inn))},
        "goldHit": {"of": len(by_model), "hit": len(hit), "rate": _rate(len(hit), len(by_model))},
        "outOfScope": {"questions": len(out), "refusedByRule": len(refused), "noAnswer": len(out) - len(refused) - len(wrong),
                       "answeredWrongly": len(wrong), "refusalRate": _rate(len(out) - len(wrong), len(out))},
        "faithfulness": {"sentencesShown": len(shown), "verbatimInSource": len(verbatim), "rate": _rate(len(verbatim), len(shown))},
        "selectorCalls": sum(r["response"].get("n_calls", 0) for r in runs),
    }


def summarize_judge(judge: dict, asked: list[str]) -> dict:
    labels = {j["id"]: j["relevance"] for j in judge.get("judgements", []) if j.get("id") in asked and j.get("relevance") in ("answers", "partly", "unrelated")}
    n = len(labels)
    c = lambda k: sum(1 for v in labels.values() if v == k)       # noqa: E731
    return {"judged": n, "answers": c("answers"), "partly": c("partly"), "unrelated": c("unrelated"), "missing": len(asked) - n, "answersRate": _rate(c("answers"), n)}


def compute() -> dict | None:
    rp, jp, sp = (os.path.join(RUNS_DIR, f) for f in ("runs.json", "judge.json", "summary.json"))
    if not os.path.exists(rp):
        return None
    from rag.index import load_public_index

    runs = json.load(open(rp, encoding="utf-8"))
    ix = load_public_index(fresh=True)
    known = {(c.id, f"s{i}"): s for c in ix.chunks() for i, s in enumerate(c.sentences)}
    meta = json.load(open(sp, encoding="utf-8")) if os.path.exists(sp) else {}
    s = summarize(runs, known)
    judge = json.load(open(jp, encoding="utf-8")) if os.path.exists(jp) else None
    asked = [r["id"] for r in runs if r["scope"] == "in" and r["response"]["answered"] and not r["response"]["degraded"]]
    return {
        "schema": 1,
        "id": "rag_answers",
        "title": "Ask the method: the recorded live run",
        "command": "python -m evals.rag_answers",
        "source": ["ml-service/evals/rag_runs/runs.json", "ml-service/evals/rag_runs/judge.json", "ml-service/evals/rag_runs/summary.json"],
        "date": meta.get("recordedAt"),
        "dateBasis": "the day scripts/record_rag_live.py ran; the figures are computed from the recorded files only",
        "caveats": [
            "Only 16 of the 38 in-scope questions were run live (the even-numbered ones up to the 32nd, chosen before any run), because the order allows 40 live calls for the whole part.",
            "A relevance judge is a model from the same free-tier provider as the selector; its labels are a second opinion, not ground truth.",
            "Out-of-scope questions are 12 written by the same author as the rules; the rules were not tuned on them after the run.",
            "Nothing a model wrote is shown: faithfulness is 1 by construction and is checked here against the committed index.",
        ],
        "recordedAt": meta.get("recordedAt"),
        "recordedBy": "scripts/record_rag_live.py",
        "model": meta.get("model"),
        "liveCallsUsed": meta.get("liveCallsUsed"),
        "liveCallsCap": meta.get("cap"),
        "stopped": meta.get("stopped"),
        "ragPromptVersion": meta.get("ragPromptVersion"),
        "ragRulesVersion": meta.get("ragRulesVersion"),
        # what check_versions reads: the versions each recorded answer carries (stamped by rag_answer, not typed here)
        "madeUnder": {"ragPromptVersions": sorted({r["response"]["ragPromptVersion"] for r in runs}),
                      "ragRulesVersions": sorted({r["response"]["ragRulesVersion"] for r in runs})},
        "questionSubset": meta.get("subset"),
        **s,
        "judge": summarize_judge(judge, asked) if judge else None,
        "judgeNote": "a model judged each answer's relevance with labels only; it is the same provider family as the selector and its labels are not ground truth",
        "rows": [{"id": r["id"], "scope": r["scope"], "answered": r["response"]["answered"], "degraded": r["response"]["degraded"], "refused": r["response"]["refused"],
                  "shown": [s["citation"]["chunkId"] + "#" + s["citation"]["sentenceId"] for s in r["response"]["sentences"]]} for r in runs],
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args(argv)
    doc = compute()
    if doc is None:
        print("no recorded run (evals/rag_runs/runs.json is absent)")
        return 0 if args.check else 1
    text = json.dumps(doc, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    if args.check:
        have = open(RESULT_PATH, encoding="utf-8").read() if os.path.exists(RESULT_PATH) else ""
        if have != text:
            print("evals/results/rag_answers.json is stale: run `python -m evals.rag_answers` and commit it")
            return 1
        print("rag_answers.json is current")
        return 0
    with open(RESULT_PATH, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"wrote {RESULT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
