"""Record the live run of "Ask the method" on the committed questions (F01 B3). Live free-tier calls, capped, run once.

    cd ml-service && .venv/bin/python scripts/record_rag_live.py [--cap 20]

Runs `rag.answer.rag_answer` (demo mode: public corpus only) for a pre-declared subset of the in-scope questions (the even-numbered ones up to
q32: 16 questions, chosen before any run) and for every out-of-scope question (those refused by rule cost no call), then ONE batched relevance
judgement of the model answers (labels only). The router is the production one with a mongomock usage store: nothing is written to MongoDB.
Limits (the order's): live calls counted in memory (router.http_attempts; retries count); on a 429 it waits once for the provider's
Retry-After, and a second 429 stops the run. Output, committed verbatim and never edited afterwards: evals/rag_runs/{runs,judge,summary}.json.
No secret is printed; the key names are only read by the env loader.
"""
from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
OUT = ROOT / "evals" / "rag_runs"

JUDGE_SYSTEM = (
    "You are FillScore's relevance judge. You are given a list of items. Each item has an id, a question and the sentences a system showed as the answer. "
    "For each item say whether the shown sentences answer the question: \"answers\" (they answer it), \"partly\" (they are on the topic and give part of "
    "the answer) or \"unrelated\". Judge only the relevance of the sentences to the question; do not judge style. Write no number and no prose.\n"
    'Return ONLY valid JSON: {"judgements": [{"id": string, "relevance": "answers" | "partly" | "unrelated"}]}'
)
JUDGE_FORMAT = {"type": "json_schema", "json_schema": {"name": "rag_judge", "strict": True, "schema": {
    "type": "object", "properties": {"judgements": {"type": "array", "items": {"type": "object", "properties": {
        "id": {"type": "string"}, "relevance": {"type": "string", "enum": ["answers", "partly", "unrelated"]}}, "required": ["id", "relevance"],
        "additionalProperties": False}}}, "required": ["judgements"], "additionalProperties": False}}}


async def main(cap: int, resume: bool) -> None:
    from mongomock_motor import AsyncMongoMockClient
    from pydantic import BaseModel

    from agents.llm_router import LLMRouter, MongoUsageStore, load_routes
    from config.env_loader import load_service_env
    from config.versions import RAG_PROMPT_VERSION, RAG_RULES_VERSION
    from evals import rag_questions as Q
    from rag.answer import rag_answer
    from rag.index import load_public_index

    load_service_env(str(ROOT / ".env"), str(ROOT.parent / "backend" / ".env"))
    tel: list = []
    state = {"stop": None}

    async def sleep(seconds: float) -> None:
        if sum(1 for t in tel if isinstance(t, dict) and t.get("outcome") == "http_429") >= 2:
            state["stop"] = "a second 429: the order says wait once for Retry-After, then stop"
            router.http_attempt_cap = router.http_attempts
            return
        await asyncio.sleep(seconds)

    router = LLMRouter(load_routes(), usage_store=MongoUsageStore(AsyncMongoMockClient()["rag_live"]), sleep=sleep)
    router.http_attempt_cap = cap
    ix = load_public_index(fresh=True)
    subset = [q for q in Q.IN_SCOPE if int(q["id"][1:]) % 2 == 0 and int(q["id"][1:]) <= 32]
    runs: list[dict] = []
    OUT.mkdir(parents=True, exist_ok=True)
    prior = 0
    if resume:                                   # a second invocation after the first one used its cap: the questions already run are kept as recorded
        runs = json.loads((OUT / "runs.json").read_text())
        prior = json.loads((OUT / "summary.json").read_text())["liveCallsUsed"]

    def save(judge: dict | None = None) -> None:
        summary = {"recordedAt": dt.date.today().isoformat(), "cap": cap + prior, "liveCallsUsed": prior + router.http_attempts, "stopped": state["stop"],
                   "model": "the router's recorded model per call: see telemetry in runs.json", "ragPromptVersion": RAG_PROMPT_VERSION,
                   "ragRulesVersion": RAG_RULES_VERSION, "subset": [q["id"] for q in subset] + [q["id"] for q in Q.OUT_OF_SCOPE], "questionsRun": len(runs)}
        (OUT / "runs.json").write_text(json.dumps(runs, indent=1) + "\n")
        (OUT / "summary.json").write_text(json.dumps(summary, indent=1) + "\n")
        if judge is not None:
            (OUT / "judge.json").write_text(json.dumps(judge, indent=1) + "\n")

    items = [{"id": q["id"], "scope": "in", "question": q["q"], "gold": q["gold"]} for q in subset] + \
            [{"id": q["id"], "scope": "out", "question": q["q"], "kind": q["kind"]} for q in Q.OUT_OF_SCOPE]
    done = {r["id"] for r in runs}
    for it in items:
        if it["id"] in done:
            continue
        if state["stop"] or router.http_attempts >= cap:
            break
        t: list = []
        resp = await rag_answer(it["question"], account_id="demo-moderate", is_demo=True, llm=router, index=ix, telemetry=t)
        tel.extend(t)
        runs.append({**it, "response": resp, "telemetry": [{k: v for k, v in x.items() if k in ("role", "model", "provider", "outcome", "attempt")} for x in t if isinstance(x, dict)]})
        save()
        print(f"{it['id']} answered={resp['answered']} degraded={resp['degraded']} refused={resp['refused']} calls={router.http_attempts}")

    class JudgeOut(BaseModel):
        judgements: list[dict]

    judged = [r for r in runs if r["scope"] == "in" and r["response"]["answered"] and not r["response"]["degraded"]]
    judge = None
    if judged and not state["stop"] and router.http_attempts < cap:
        payload = [{"id": r["id"], "question": r["question"], "shown": [s["text"] for s in r["response"]["sentences"]]} for r in judged]
        try:
            out = await router.complete("synthesis", JUDGE_SYSTEM, json.dumps(payload), JudgeOut, max_tokens=700, temperature=0.0, telemetry=tel, response_format=JUDGE_FORMAT)
            judge = {"asked": [p["id"] for p in payload], "judgements": out.judgements}
        except Exception as exc:                              # recorded as it failed; never retried by hand
            judge = {"asked": [p["id"] for p in payload], "judgements": [], "error": type(exc).__name__}
    save(judge)
    print(f"done: {len(runs)} questions, live calls used {prior + router.http_attempts} (this invocation {router.http_attempts} of {cap}), stopped={state['stop']}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cap", type=int, default=20)
    ap.add_argument("--resume", action="store_true", help="keep the runs already recorded and run only the questions that are missing")
    a = ap.parse_args()
    asyncio.run(main(a.cap, a.resume))
