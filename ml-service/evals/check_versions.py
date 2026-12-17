"""CI check (order of 2026-12-05, D2): a prompt or claim-rules version may not change without a new committed eval result made under it.

`python -m evals.check_versions` exits 1 and names each failing version. For every version constant in config/versions.py that shapes a model's
output (PROMPT_VERSION, CLAIM_RULES_VERSION, SINGLE_PROMPT_VERSION, ASK_PROMPT_VERSION, ASK_CLAIM_RULES_VERSION) two things must hold:
  1. evals/results/VERSIONS.json names that exact version (so a bump has to touch the manifest in the same change, and a reviewer sees it);
  2. a committed result file records the version under `madeUnder` (the exporter derives that from the recordings and run files), unless the
     version is in BASELINE: the value in force when this check was introduced (2026-12-05), for which no recording exists (docs/EVALUATION.md
     says so). A baseline covers that one value only; the next bump needs a real result.
Offline: no network, no database, no clock."""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from config import versions as V  # noqa: E402

RESULTS_DIR = os.path.join(HERE, "results")
MANIFEST = "VERSIONS.json"

# key -> (result file, path inside it to the version or list of versions the result was made under)
EVIDENCE = {
    "PROMPT_VERSION": ("invariants.json", ("madeUnder", "promptVersions")),
    "SINGLE_PROMPT_VERSION": ("invariants.json", ("madeUnder", "singlePromptVersions")),
    "CLAIM_RULES_VERSION": ("invariants.json", ("madeUnder", "claimRulesVersions")),
    "ASK_PROMPT_VERSION": ("ask_typed_claims.json", ("madeUnder", "askPromptVersions")),
    "ASK_CLAIM_RULES_VERSION": ("ask_typed_claims.json", ("madeUnder", "askClaimRulesVersions")),
    "RAG_PROMPT_VERSION": ("rag_answers.json", ("madeUnder", "ragPromptVersions")),
    "RAG_RULES_VERSION": ("rag_answers.json", ("madeUnder", "ragRulesVersions")),
}
# Version constants that are not checked here, each with the reason. A new *_VERSION in config/versions.py must be added to EVIDENCE or here
# (tests/test_check_versions.py fails otherwise).
EXEMPT = {
    "MEASURE_VERSION": "Deterministic measurement code: no model output depends on it; its figures are covered by the measurement tests and the locked fixtures.",
    "SCORING_V2_VERSION": "Deterministic scoring code, versioned beside the frozen v1 score; its figures are covered by the scoring tests and goldens, not by an LLM evaluation.",
    "QUERY_PLAN_PROMPT_VERSION": "F03 (2026-12-17): the planner's recorded replies are scored by evals/query_plan_eval.py into evals/results/query_plan.json, which does not exist until the live recording is made. Move this and QUERY_PLAN_RULES_VERSION into EVIDENCE (with a manifest entry) when it is committed.",
    "QUERY_PLAN_RULES_VERSION": "F03 (2026-12-17): schema, validator and executor rules are deterministic code covered by tests/test_query_plan_*.py with hand-computed fixtures; no model output depends on them directly. See QUERY_PLAN_PROMPT_VERSION.",
    "METRICS_VERSION": "Shapes the packet a model reads, and is pinned by every golden set manifest and checked by `python -m evals.dump_golden_packets --check`.",
}
# In force on 2026-12-05 with no recording made under them. Only these exact values are excused.
BASELINE = {"PROMPT_VERSION": "1.8.0", "CLAIM_RULES_VERSION": "1.4.0", "ASK_CLAIM_RULES_VERSION": "1.1.0"}


def current_versions() -> dict[str, str]:
    return {k: getattr(V, k) for k in EVIDENCE}


def _made_under(doc: dict, path: tuple[str, ...]) -> list[str]:
    node = doc
    for p in path:
        node = node.get(p) if isinstance(node, dict) else None
    if node is None:
        return []
    return [node] if isinstance(node, str) else list(node)


def check(current: dict[str, str] | None = None, results_dir: str = RESULTS_DIR) -> list[str]:
    current = current or current_versions()
    problems: list[str] = []
    try:
        with open(os.path.join(results_dir, MANIFEST), encoding="utf-8") as f:
            manifest = json.load(f).get("versions", {})
    except (OSError, ValueError):
        return [f"{MANIFEST} is missing or is not valid JSON"]
    for key, version in current.items():
        label = f"{key} {version}"
        entry = manifest.get(key)
        if entry is None:
            problems.append(f"{label}: the manifest {MANIFEST} has no entry for {key}")
            continue
        if entry.get("version") != version:
            problems.append(f"{label}: the manifest {MANIFEST} names {entry.get('version')}, update it in the same change as the version")
        file, path = EVIDENCE[key]
        for listed in entry.get("results", []):
            if not os.path.exists(os.path.join(results_dir, listed)):
                problems.append(f"{label}: the result file {listed} listed in the manifest is missing")
        p = os.path.join(results_dir, file)
        if not os.path.exists(p):
            problems.append(f"{label}: the result file {file} is missing")
            continue
        with open(p, encoding="utf-8") as f:
            made_under = _made_under(json.load(f), path)
        if version in made_under or BASELINE.get(key) == version:
            continue
        problems.append(f"{label}: no committed eval result was made under it (the results in {file} were made under "
                        f"{', '.join(made_under) or 'nothing recorded'}); record the evaluation under the new version and run "
                        f"`python -m evals.export_results`")
    return problems


def main() -> int:
    problems = check()
    for p in problems:
        print(p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
