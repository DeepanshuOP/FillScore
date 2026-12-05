"""Order of 2026-12-05, D2: `python -m evals.check_versions` fails when a prompt or claim-rules version changes without a new committed eval
result made under it. Every expected value is a hand count over the committed recordings (36 files: Council prompt 1.5.0 x9 and 1.7.0 x9, single
call 1.2.0 x9 and 1.5.0 x9; none carries a claim-rules stamp, which means rules 1.0.0, see agents/schemas.py) or a version string written here."""
import json
import os
import shutil

import pytest

from config import versions as V
from evals import check_versions as cv
from evals import export_results as ex


def _current(**over):
    cur = {"PROMPT_VERSION": V.PROMPT_VERSION, "CLAIM_RULES_VERSION": V.CLAIM_RULES_VERSION, "ASK_PROMPT_VERSION": V.ASK_PROMPT_VERSION,
           "ASK_CLAIM_RULES_VERSION": V.ASK_CLAIM_RULES_VERSION, "SINGLE_PROMPT_VERSION": V.SINGLE_PROMPT_VERSION}
    cur.update(over)
    return cur


@pytest.fixture()
def results(tmp_path):
    """A private copy of the committed results and manifest, so a test can change either without touching the repo."""
    d = tmp_path / "results"
    shutil.copytree(ex.RESULTS_DIR, d)
    return str(d)


def _edit(path, fn):
    p = json.loads(open(path).read())
    fn(p)
    open(path, "w").write(json.dumps(p, indent=2, sort_keys=True) + "\n")


def test_the_exporter_says_which_versions_the_recordings_were_made_under():
    mu = ex.build_results()["invariants.json"]["madeUnder"]
    assert mu["promptVersions"] == ["1.5.0", "1.7.0"]          # the Council arm only: a Council bump cannot be excused by the single call's recordings
    assert mu["singlePromptVersions"] == ["1.2.0", "1.5.0"]
    # counted by file: 18 recordings carry claim_rules_version 1.1.0 (the second recording day), 18 carry no stamp = 1.0.0
    assert mu["claimRulesVersions"] == ["1.0.0", "1.1.0"]


def test_the_committed_state_passes():
    assert cv.check() == []


def test_a_claim_rules_bump_with_no_new_result_fails_and_names_the_key():
    problems = cv.check(_current(CLAIM_RULES_VERSION="1.5.0"))
    assert all(p.startswith("CLAIM_RULES_VERSION 1.5.0:") for p in problems) and len(problems) == 2
    assert any("no committed eval result was made under it" in p for p in problems)
    assert any("manifest" in p for p in problems)


def test_a_prompt_bump_with_no_new_result_fails():
    problems = cv.check(_current(PROMPT_VERSION="1.9.0"))
    assert {p.split(":")[0] for p in problems} == {"PROMPT_VERSION 1.9.0"}
    assert any("no committed eval result was made under it" in p for p in problems)


def test_a_prompt_bump_passes_once_a_result_made_under_it_and_the_manifest_are_committed(results):
    _edit(os.path.join(results, "invariants.json"), lambda d: d["madeUnder"]["promptVersions"].append("1.9.0"))
    # the result is there but the manifest still names 1.8.0: a bump must also update it, in the same change
    only = cv.check(_current(PROMPT_VERSION="1.9.0"), results)
    assert len(only) == 1 and "manifest" in only[0]
    _edit(os.path.join(results, "VERSIONS.json"), lambda d: d["versions"]["PROMPT_VERSION"].update({"version": "1.9.0"}))
    assert cv.check(_current(PROMPT_VERSION="1.9.0"), results) == []


def test_a_listed_result_file_that_is_missing_fails(results):
    os.remove(os.path.join(results, "invariants.json"))
    problems = cv.check(_current(), results)
    assert any("invariants.json" in p and "missing" in p for p in problems)


def test_an_unlisted_key_or_a_stale_manifest_entry_fails(results):
    _edit(os.path.join(results, "VERSIONS.json"), lambda d: d["versions"].pop("ASK_PROMPT_VERSION"))
    assert any(p.startswith("ASK_PROMPT_VERSION") and "manifest" in p for p in cv.check(_current(), results))


def test_every_version_constant_is_checked_or_exempt_with_a_reason():
    # Phase D reviewer: a new *_VERSION in config/versions.py must not be silently uncovered
    names = {n for n in dir(V) if n.endswith("_VERSION") and isinstance(getattr(V, n), str)}
    assert names == set(cv.EVIDENCE) | set(cv.EXEMPT)
    assert set(cv.EVIDENCE).isdisjoint(cv.EXEMPT)
    assert all(isinstance(reason, str) and len(reason) > 20 for reason in cv.EXEMPT.values())


def test_a_council_prompt_bump_is_not_excused_by_the_single_call_recordings(results):
    # 1.2.0 exists only as a single-call prompt version; as the Council's PROMPT_VERSION it has no evidence of its own
    problems = cv.check(_current(PROMPT_VERSION="1.2.0"), results)
    assert any("no committed eval result was made under it" in p for p in problems)


def test_the_baseline_covers_only_the_present_value_of_a_version_with_no_recording():
    # 1.8.0 and 1.4.0 are in force today and no recording was made under them (docs/EVALUATION.md says so): allowed as they are, never as a bump
    assert cv.BASELINE == {"PROMPT_VERSION": "1.8.0", "CLAIM_RULES_VERSION": "1.4.0", "ASK_CLAIM_RULES_VERSION": "1.1.0"}
    assert cv.check(_current(ASK_CLAIM_RULES_VERSION="1.2.0")) != []
