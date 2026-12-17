"""Result files for the public /evals page (order of 2026-12-05, D1). Offline: no network, no database, no LLM, no clock.

`python -m evals.export_results`          writes evals/results/*.json from the committed recordings and run files
`python -m evals.export_results --check`  exits 1 when a committed result file differs from what the inputs produce (CI runs it)

Every number in a result file is computed here by the same code the offline evaluation uses (run_offline, placeholder_compliance), never typed.
The page renders these files and nothing else. A date comes from the inputs where they carry one (the typed-claims runs carry `recordedAt`);
the recordings of the Council and the single call carry no timestamp, so their date is the one docs/EVALUATION.md records for the command
that judged them, and `dateBasis` says so."""
from __future__ import annotations

import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)          # ml-service
REPO = os.path.dirname(ROOT)
RESULTS_DIR = os.path.join(HERE, "results")
for p in (ROOT,):
    if p not in sys.path:
        sys.path.insert(0, p)

from config import versions as V  # noqa: E402
from evals import golden_sets, placeholder_compliance, run_offline  # noqa: E402
from evals.invariants import NAMES, agent_evidence, check_all, claim_rules_1_2_0, claim_rules_1_3_0  # noqa: E402

SCHEMA = 1
# Recordings carry no timestamp: the date of the offline runs is the one docs/EVALUATION.md records ("Both were run on 2026-11-22").
OFFLINE_RUN_DATE = "2026-11-22"
OFFLINE_DATE_BASIS = "docs/EVALUATION.md records that the offline evaluation was run on this date; the recordings carry no timestamp"
ARM_LABELS = {"council": "Nine-call Council", "single": "Single call"}
# the versions run_offline applies to every recording (its claim_rules_1_2_0 and claim_rules_1_3_0 columns)
CLAIM_RULES_MEASURED = {"flaggedRules120": "1.2.0", "flaggedRules130": "1.3.0"}
PLACEHOLDER_DATE_BASIS = ("docs/research/LOG.md §AI records this command's run under the orders of this date; "
                          "the recordings and demo runs carry no timestamp of their own")
CURRENT = {"prompt": V.PROMPT_VERSION, "claimRules": V.CLAIM_RULES_VERSION, "singlePrompt": V.SINGLE_PROMPT_VERSION, "metrics": V.METRICS_VERSION}


def _rel(path: str) -> str:
    return os.path.relpath(path, REPO).replace(os.sep, "/")


def _load(path: str):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _recordings() -> list[dict]:
    return [_load(p) for p in sorted(glob.glob(os.path.join(HERE, "recordings", "*.json")))]


def _num(v):
    """A measured number as it is, or None when it was not measured (never 0)."""
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _pct(n: int, total: int) -> float | None:
    return round(100 * n / total, 1) if total else None


def _invariants() -> dict:
    """Per arm: runs, gated violations, and the measured (not gated) misses, exactly as run_offline counts them."""
    arms = {k: {"key": k, "label": lab, "runs": 0, "invariantsPerRun": len(NAMES), "gatedViolations": 0, "evidenceCitedMisses": 0,
                "flaggedRules120": 0, "flaggedRules130": 0} for k, lab in ARM_LABELS.items()}
    for name in golden_sets.list_sets():
        manifest = golden_sets.read_manifest(name)
        if manifest.get("recorded") is not True:
            continue
        golden = run_offline.load_golden(name)
        for label, gid, res in run_offline.collect_runs(golden, True, name):
            if not label.startswith("rec:"):
                continue                      # the stored demo fixtures are not part of the two-arm comparison
            arm = "single" if label.startswith(run_offline.INFORMATIONAL_PREFIX) else "council"
            a = arms[arm]
            outs = check_all(res, golden[gid])
            outs["claim_rules_1_2_0"] = claim_rules_1_2_0(res, golden[gid])
            outs["claim_rules_1_3_0"] = claim_rules_1_3_0(res, golden[gid])
            a["runs"] += 1
            a["gatedViolations"] += sum(1 for n, o in outs.items() if not o.ok and n not in run_offline.MEASURED)
            a["evidenceCitedMisses"] += 0 if outs["evidence_cited"].ok else 1
            a["flaggedRules120"] += 0 if outs["claim_rules_1_2_0"].ok else 1
            a["flaggedRules130"] += 0 if outs["claim_rules_1_3_0"].ok else 1
    recs = _recordings()
    single = [r for r in recs if r["council_result"].get("arm") == "single_call"]
    council = [r for r in recs if r["council_result"].get("arm") != "single_call"]
    prompt_versions = sorted({r["council_result"]["prompt_version"] for r in council if r["council_result"].get("prompt_version")})
    single_versions = sorted({r["council_result"]["prompt_version"] for r in single if r["council_result"].get("prompt_version")})
    # every figure in a caveat is computed here from the recordings and the rows (nothing is typed): traders and runs per trader and arm
    traders = sorted({r["golden_id"] for r in recs})
    per = {(r["council_result"].get("arm") == "single_call", r["golden_id"]) for r in recs}
    counts = {k: sum(1 for r in recs if (r["council_result"].get("arm") == "single_call", r["golden_id"]) == k) for k in per}
    runs_each = sorted(set(counts.values()))
    each = f"{runs_each[0]} runs per trader and arm" if len(runs_each) == 1 else "a different number of runs per trader and arm"
    several = "more than one prompt version" if len(set(prompt_versions) | set(single_versions)) > 1 else "one prompt version"
    c, s = arms["council"], arms["single"]
    return {
        "schema": SCHEMA, "id": "invariants", "title": "Offline invariants over the stored recordings",
        "command": "python ml-service/evals/run_offline.py",
        "source": ["ml-service/evals/recordings", "ml-service/evals/golden", "ml-service/evals/run_offline.py", "ml-service/evals/invariants.py"],
        "date": OFFLINE_RUN_DATE, "dateBasis": OFFLINE_DATE_BASIS,
        "caveats": [
            f"The {len(recs)} recordings are {len(traders)} synthetic demo traders with {each}, made under {several}. This is a small, descriptive check, not evidence that one arm is better.",
            "A claim rule judges the words of a run; a run can be flagged for one sentence.",
            f"evidence_cited was missed on {c['evidenceCitedMisses']} of {c['runs']} Council runs and {s['evidenceCitedMisses']} of {s['runs']} single-call runs: "
            "the recordings were made before the renderer fix that lets a run state the required value. It is reported, not gated.",
            f"Claim rules {CLAIM_RULES_MEASURED['flaggedRules120']} and {CLAIM_RULES_MEASURED['flaggedRules130']} are measured on every recording, whatever rules it was made under.",
        ],
        "rows": [arms["council"], arms["single"]],
        "currentVersions": CURRENT,
        "claimRulesMeasured": CLAIM_RULES_MEASURED,
        "madeUnder": {
            "promptVersions": prompt_versions,                 # the Council arm only
            "singlePromptVersions": single_versions,
            # a result with no stamp was made under claim rules 1.0.0 (agents/schemas.py)
            "claimRulesVersions": sorted({r["council_result"].get("claim_rules_version") or "1.0.0" for r in recs}),
        },
        "recordingsTotal": len(recs),
        "recordingsAtCurrentPromptVersion": sum(1 for r in recs if r["council_result"].get("prompt_version") == V.PROMPT_VERSION),
    }


def _placeholders() -> dict:
    runs = placeholder_compliance.load_runs()
    rows = []
    for r in placeholder_compliance.aggregate(runs):
        n = r["outputs"]
        rows.append({"arm": r["arm"], "role": r["role"], "model": r["model"], "runs": r["runs"], "outputs": n,
                     "written": r["written"], "writtenPct": _pct(r["written"], n),
                     "regenerated": r["regenerated"], "regeneratedPct": _pct(r["regenerated"], n),
                     "fallback": r["fallback"], "fallbackPct": _pct(r["fallback"], n),
                     "numeralRedactions": r["numeral_redactions"], "claimRedactions": r["claim_redactions"]})
    return {
        "schema": SCHEMA, "id": "placeholder_compliance", "title": "Placeholder compliance: who wrote the text that reached the user",
        "command": "python ml-service/evals/placeholder_compliance.py",
        "source": ["ml-service/evals/recordings", "ml-service/demo_runs", "ml-service/evals/placeholder_compliance.py"],
        "date": OFFLINE_RUN_DATE, "dateBasis": PLACEHOLDER_DATE_BASIS,
        "caveats": [
            "Unit: one agent output. Written: the model's text was used as written. Regenerated: a number outside a placeholder made the system ask again once. Code fallback: the text was removed and code built a sentence.",
            "Numeral redactions and claim-rule redactions count sentences removed.",
            "Models are the router's record for that role; the runs span several prompt versions and are descriptive, not a model ranking.",
        ],
        "runsCounted": len(runs),
        "rows": rows,
    }


def _ask() -> dict:
    d = os.path.join(HERE, "ask_claims_runs")
    s = _load(os.path.join(d, "summary.json"))
    runs = _load(os.path.join(d, "claims_runs.json")) + _load(os.path.join(d, "free_runs.json"))
    dates = sorted({r["recordedAt"][:10] for r in runs if r.get("recordedAt")})
    models = sorted({m for r in runs for m in (r.get("models") or [])})
    # the versions come from the stamp each stored answer carries, not from the summary's own typed fields; the two must agree
    stamped = [r.get("result") or {} for r in _load(os.path.join(d, "claims_runs.json"))]
    prompt_versions = sorted({x["ask_prompt_version"] for x in stamped if x.get("ask_prompt_version")})
    rules_versions = sorted({x["ask_claim_rules_version"] for x in stamped if x.get("ask_claim_rules_version")})
    if prompt_versions != [s["askPromptVersion"]]:
        raise ValueError(f"summary.json says ask prompt {s['askPromptVersion']} but the stored answers carry {prompt_versions}")
    if rules_versions != [s["askClaimRulesVersion"]]:
        raise ValueError(f"summary.json says ask claim rules {s['askClaimRulesVersion']} but the stored answers carry {rules_versions}")

    def row(key: str, label: str) -> dict:
        x = s[key]
        return {"key": key, "label": label, "questions": x["questions"], "written": x["written"], "degraded": x["degraded"],
                "schemaInvalid": x["schema_invalid"], "callsMean": _num(x.get("calls_mean"))}
    one_model = "one model" if len(models) == 1 else f"{len(models)} models"

    return {
        "schema": SCHEMA, "id": "ask_typed_claims", "title": "Ask: typed claims instead of sentences",
        "command": "python ml-service/scripts/compare_ask_paths.py",
        "source": ["ml-service/evals/ask_claims_runs/summary.json", "ml-service/evals/ask_claims_runs/claims_runs.json",
                   "ml-service/evals/ask_claims_runs/free_runs.json", "ml-service/evals/ask_questions.py"],
        "date": dates[-1], "dateBasis": "recordedAt of the last recorded run in the committed run files",
        "caveats": [
            f"One account and {one_model}, one run per question: this shows the mechanism works, not how often.",
            "Answers used as the model wrote them: for the old path the code changed nothing; for the new path the claims passed every check (the words are code's).",
            "The new path can be partial: it has no claim for an order count and limits the number of claims in a set.",
            f"The committed answers were made under ask claim rules {', '.join(rules_versions)}; the rules in force now are {V.ASK_CLAIM_RULES_VERSION}.",
        ],
        "liveCallsUsed": s["live_calls_used"], "liveCallCap": s["cap"],
        "madeUnder": {"askPromptVersions": prompt_versions, "askClaimRulesVersions": rules_versions, "account": s["account"], "models": models},
        "currentVersions": {"askPrompt": V.ASK_PROMPT_VERSION, "askClaimRules": V.ASK_CLAIM_RULES_VERSION},
        "rows": [row("free", "Old: the model writes placeholder sentences"), row("claims", "New: the model returns typed claims")],
    }


def build_results() -> dict[str, dict]:
    out = {"invariants.json": _invariants(), "placeholder_compliance.json": _placeholders(), "ask_typed_claims.json": _ask()}
    return out


def _dump(d: dict) -> str:
    return json.dumps(d, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def write_results(directory: str = RESULTS_DIR) -> None:
    os.makedirs(directory, exist_ok=True)
    for name, d in build_results().items():
        with open(os.path.join(directory, name), "w", encoding="utf-8") as f:
            f.write(_dump(d))


# Result files written by their own commands, each with its own --check (or, for the memory file, none: its numbers move run to run).
OWN_COMMAND_RESULTS = {
    "rag_retrieval.json": "python -m evals.rag_retrieval --check",
    "rag_answers.json": "python -m evals.rag_answers --check",
    "query_plan.json": "python -m evals.query_plan_eval --check",
    "rag_memory.json": "python scripts/measure_rag_rss.py (measured; not recomputed by a check)",
}


def check_results(directory: str = RESULTS_DIR) -> list[str]:
    problems = []
    built = build_results()
    for name, d in built.items():
        p = os.path.join(directory, name)
        if not os.path.exists(p):
            problems.append(f"{name} is missing")
        elif open(p, encoding="utf-8").read() != _dump(d):
            problems.append(f"{name} differs from what the committed inputs produce")
    for p in sorted(glob.glob(os.path.join(directory, "*.json"))):
        n = os.path.basename(p)
        if n not in built and n != "VERSIONS.json" and n not in OWN_COMMAND_RESULTS:
            problems.append(f"{n} is not produced by the exporter")
    return problems


def main(argv: list[str]) -> int:
    if "--check" in argv:
        problems = check_results()
        for p in problems:
            print(p)
        return 1 if problems else 0
    write_results()
    print(f"wrote {len(build_results())} files to {_rel(RESULTS_DIR)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
