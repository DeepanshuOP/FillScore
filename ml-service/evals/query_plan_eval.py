"""Quality of the query planner (F03) on the committed questions (evals/query_plan_questions.py). Offline and deterministic: no network, no model,
no clock. It scores REPLIES RECORDED earlier (evals/query_plan_runs/runs.json, made by scripts/record_query_plan_live.py).

    python -m evals.query_plan_eval           writes evals/results/query_plan.json (exit 1 when there is no recorded run)
    python -m evals.query_plan_eval --check   exits 1 when the committed result differs from what the recorded run produces;
                                              prints "no recorded run" and exits 0 when there is none yet

Metrics (over the recorded questions): validity rate = replies that are a valid plan or a valid refusal (a reply that is an error class, or a
plan the validator refuses, is not valid); exact match = the validated reply equals the validated gold plan (defaults filled in), or, for a gold
refusal, is a refusal with the same reason; refusal correct = of the gold refusals, the share answered with a valid refusal of any reason.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from config.versions import QUERY_PLAN_PROMPT_VERSION, QUERY_PLAN_RULES_VERSION  # noqa: E402
from evals import query_plan_questions as Q  # noqa: E402
from query_plan.validator import validate_reply  # noqa: E402

EVAL_NOW = dt.datetime(2026, 12, 17, tzinfo=dt.timezone.utc)      # fixed: gold windows end before it, and no clock is read
RUNS_PATH = os.path.join(ROOT, "evals", "query_plan_runs", "runs.json")
RESULT_PATH = os.path.join(ROOT, "evals", "results", "query_plan.json")


def _judge(reply, gold: dict, now: dt.datetime) -> dict:
    kind, plan, reason = validate_reply(reply, now)
    if "plan" in gold:
        _k, gplan, _r = validate_reply(gold["plan"], now)
        exact = kind == "plan" and plan == gplan
    else:
        exact = kind == "refusal" and reason == gold["refusal"]
    return {"kind": kind, "reason": reason, "valid": kind != "invalid", "exact": exact}


def validity_rate(replies: list, now: dt.datetime) -> float | None:
    if not replies:
        return None
    return sum(1 for r in replies if validate_reply(r, now)[0] != "invalid") / len(replies)


def exact_match_rate(replies: list, gold: list[dict], now: dt.datetime) -> float | None:
    if not replies:
        return None
    return sum(1 for r, g in zip(replies, gold) if _judge(r, g, now)["exact"]) / len(replies)


def refusal_correct_rate(replies: list, gold: list[dict], now: dt.datetime) -> float | None:
    pairs = [(r, g) for r, g in zip(replies, gold) if "refusal" in g]
    if not pairs:
        return None
    return sum(1 for r, _g in pairs if validate_reply(r, now)[0] == "refusal") / len(pairs)


def compute(runs_doc: dict) -> dict:
    by_id = {r["id"]: r for r in runs_doc.get("runs", [])}
    items = [i for i in Q.gold_items() if i["id"] in by_id]
    replies = [by_id[i["id"]]["reply"] for i in items]
    golds = [i["gold"] for i in items]
    rows = []
    for i, reply, gold in zip(items, replies, golds):
        j = _judge(reply, gold, EVAL_NOW)
        rows.append({"id": i["id"], "question": i["question"], "gold": gold, "reply": reply, "kind": j["kind"], "reason": j["reason"],
                     "valid": j["valid"], "exact": j["exact"]})

    def r6(v):
        return None if v is None else round(v, 6)

    refusals = [g for g in golds if "refusal" in g]
    qbytes = json.dumps(Q.gold_items(), sort_keys=True).encode()
    return {
        "schema": 1,
        "command": "python -m evals.query_plan_eval",
        "evalNow": EVAL_NOW.isoformat().replace("+00:00", "Z"),
        "versions": {"queryPlanPromptVersion": QUERY_PLAN_PROMPT_VERSION, "queryPlanRulesVersion": QUERY_PLAN_RULES_VERSION},
        "questions": len(Q.gold_items()),
        "recorded": len(items),
        "counts": {"valid": sum(1 for r in rows if r["valid"]), "exact": sum(1 for r in rows if r["exact"]), "goldRefusals": len(refusals),
                   "refusalsAnswered": sum(1 for r in rows if "refusal" in r["gold"] and r["kind"] == "refusal")},
        "validityRate": r6(validity_rate(replies, EVAL_NOW)),
        "exactMatchRate": r6(exact_match_rate(replies, golds, EVAL_NOW)),
        "refusalCorrectRate": r6(refusal_correct_rate(replies, golds, EVAL_NOW)),
        "questionsSha256": hashlib.sha256(qbytes).hexdigest(),
        "rows": rows,
    }


def render(doc: dict) -> str:
    return json.dumps(doc, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args(argv)
    if not os.path.exists(RUNS_PATH):
        print("no recorded run: evals/query_plan_runs/runs.json is absent (record it with scripts/record_query_plan_live.py)")
        return 0 if args.check else 1
    with open(RUNS_PATH, encoding="utf-8") as f:
        text = render(compute(json.load(f)))
    if args.check:
        have = open(RESULT_PATH, encoding="utf-8").read() if os.path.exists(RESULT_PATH) else ""
        if have != text:
            print("evals/results/query_plan.json is stale: run `python -m evals.query_plan_eval` and commit it")
            return 1
        print("query_plan.json is current")
        return 0
    with open(RESULT_PATH, "w", encoding="utf-8") as f:
        f.write(text)
    d = json.loads(text)
    print(f"wrote {RESULT_PATH}: {d['recorded']} of {d['questions']} questions, validity {d['validityRate']}, exact {d['exactMatchRate']}, "
          f"refusal correct {d['refusalCorrectRate']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
