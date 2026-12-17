"""Record the query planner's replies on the committed F03 questions, live (one call per question). NOT run by the tests.

    cd ml-service && .venv/bin/python scripts/record_query_plan_live.py [--cap 40]

For each question of `evals/query_plan_questions.py` (in-scope first, then the out-of-scope ones) it asks the planner once through
`query_plan.planner.plan_question` with the committed routes and the real free-tier providers; the rule-based refusal of advice is NOT applied
here, so the model's own reply is recorded. Usage is counted in memory (a mongomock store): nothing is written to MongoDB, nothing to Atlas.
Limits: at most --cap live HTTP calls in total (the router's attempt cap stops the run and the stop is printed and saved); on a 429 it waits
once for the provider's Retry-After and a second 429 stops the run.
Output (verbatim, never edited afterwards): evals/query_plan_runs/runs.json, rewritten after every question:
  {"recordedWith": {versions, cap, calls used, stopped}, "runs": [{"id", "question", "reply" (the parsed JSON, or the error class name), "telemetry"}]}
Then score it with `python -m evals.query_plan_eval`. No secret is printed; key names are only read by the env loader.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

OUT = ROOT / "evals" / "query_plan_runs" / "runs.json"


class StopAfterSecond429:
    """The sleep the router is given: it waits, unless two 429s have been seen (finished questions plus `current`, the telemetry list of the
    question being asked now). On the second it calls `stop` and does not wait."""

    def __init__(self, finished: list, stop, real_sleep=asyncio.sleep):
        self.finished, self.current, self.reason = finished, [], None
        self._stop, self._real_sleep = stop, real_sleep

    async def sleep(self, seconds: float) -> None:
        seen = [t for t in self.finished + self.current if isinstance(t, dict) and t.get("outcome") == "http_429"]
        if len(seen) >= 2:
            self.reason = "a second 429: wait once for Retry-After, then stop"
            self._stop()
            return
        await self._real_sleep(seconds)


async def main(cap: int) -> None:
    from mongomock_motor import AsyncMongoMockClient

    from agents.llm_router import LLMRouter, MongoUsageStore, load_routes
    from config.env_loader import load_service_env
    from config.versions import QUERY_PLAN_PROMPT_VERSION, QUERY_PLAN_RULES_VERSION
    from evals.query_plan_eval import EVAL_NOW
    from evals.query_plan_questions import gold_items
    from query_plan.planner import plan_question

    load_service_env(str(ROOT / ".env"), str(ROOT.parent / "backend" / ".env"))
    tel_all: list = []

    def refuse_further_attempts() -> None:
        router.http_attempt_cap = router.http_attempts          # the next attempt is refused by the router

    gate = StopAfterSecond429(tel_all, refuse_further_attempts)
    router = LLMRouter(load_routes(), usage_store=MongoUsageStore(AsyncMongoMockClient()["query_plan_record"]), sleep=gate.sleep)
    router.http_attempt_cap = cap
    runs: list[dict] = []
    stopped = None
    OUT.parent.mkdir(parents=True, exist_ok=True)

    def save() -> None:
        doc = {"recordedWith": {"queryPlanPromptVersion": QUERY_PLAN_PROMPT_VERSION, "queryPlanRulesVersion": QUERY_PLAN_RULES_VERSION, "cap": cap,
                                "liveCallsUsed": router.http_attempts, "stopped": stopped,
                                "recordedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")},
               "runs": runs}
        OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")

    for item in gold_items():
        if router.http_attempts >= cap or gate.reason:
            stopped = gate.reason or f"the live-call cap of {cap} was reached"
            break
        tel: list = []
        gate.current = tel
        try:
            reply = await plan_question(item["question"], router, EVAL_NOW, tel)
        except Exception as exc:                 # recorded as the error class: a failure is a measured outcome, not a retry
            reply = type(exc).__name__
        tel_all.extend(tel)
        gate.current = []
        runs.append({"id": item["id"], "question": item["question"], "reply": reply, "telemetry": tel})
        print(f"{item['id']}: calls so far {router.http_attempts}, reply kind {type(reply).__name__}")
        save()
    save()
    print(f"live calls used: {router.http_attempts} of cap {cap}; stopped: {stopped}")


if __name__ == "__main__":
    if os.environ.get("FILLSCORE_E2E_NO_LLM") == "1":
        sys.exit("FILLSCORE_E2E_NO_LLM=1: refusing to run live")
    cap = int(sys.argv[sys.argv.index("--cap") + 1]) if "--cap" in sys.argv else 40
    asyncio.run(main(cap))
