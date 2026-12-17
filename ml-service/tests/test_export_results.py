"""Order of 2026-12-05, D1: `python -m evals.export_results` turns the committed recordings and run files into result files that the public
/evals page renders. Expected values below are the figures already recorded by hand in docs/EVALUATION.md (made on 2026-11-22 and 2026-11-23
by the commands named there); the exporter must reproduce them from the files, with no clock and no network."""
import json
import os

import pytest

from evals import export_results as ex


@pytest.fixture(scope="module")
def docs():
    return ex.build_results()


def test_the_three_result_files_exist_with_their_ids(docs):
    assert sorted(docs) == ["ask_typed_claims.json", "invariants.json", "placeholder_compliance.json"]
    for name, d in docs.items():
        assert d["id"] == name[:-5] and d["schema"] == 1
        assert d["title"] and d["command"] and d["source"] and d["caveats"]
        assert d["date"] and d["dateBasis"]


def test_invariants_reproduce_the_documented_table(docs):
    rows = {r["key"]: r for r in docs["invariants.json"]["rows"]}
    # docs/EVALUATION.md, first table: Nine-call Council 18 runs, 6 invariants, 0 gated violations, evidence_cited misses 18 of 18, flagged 14 of 18 (1.2.0), 14 of 18 (1.3.0);
    # Single call 18 runs, 6, 0, 18 of 18, 4 of 18, 4 of 18
    assert rows["council"] | {"label": ""} == {"key": "council", "label": "", "runs": 18, "invariantsPerRun": 6, "gatedViolations": 0, "evidenceCitedMisses": 18, "flaggedRules120": 14, "flaggedRules130": 14}
    assert rows["single"] | {"label": ""} == {"key": "single", "label": "", "runs": 18, "invariantsPerRun": 6, "gatedViolations": 0, "evidenceCitedMisses": 18, "flaggedRules120": 4, "flaggedRules130": 4}
    assert rows["council"]["label"] == "Nine-call Council" and rows["single"]["label"] == "Single call"


def test_invariants_carry_the_versions_and_say_nothing_was_recorded_under_the_current_ones(docs):
    d = docs["invariants.json"]
    from config import versions as v
    assert d["currentVersions"] == {"prompt": v.PROMPT_VERSION, "claimRules": v.CLAIM_RULES_VERSION, "singlePrompt": v.SINGLE_PROMPT_VERSION, "metrics": v.METRICS_VERSION}
    # counted from the 36 recording files: council 1.5.0 x9 and 1.7.0 x9, single 1.2.0 x9 and 1.5.0 x9
    # the Council arm only (the single call's own versions are listed apart): Council prompts 1.5.0 x9 and 1.7.0 x9
    assert d["madeUnder"]["promptVersions"] == ["1.5.0", "1.7.0"]
    assert d["madeUnder"]["singlePromptVersions"] == ["1.2.0", "1.5.0"]
    # Phase D reviewer: no figure in a caveat is typed; each is built from the rows. Hand counts: 36 recordings, 3 traders, 18 runs per arm = 6 per trader and arm
    assert d["caveats"][0] == "The 36 recordings are 3 synthetic demo traders with 6 runs per trader and arm, made under more than one prompt version. This is a small, descriptive check, not evidence that one arm is better."
    assert "evidence_cited was missed on 18 of 18 Council runs and 18 of 18 single-call runs" in " ".join(d["caveats"])
    assert any(c.startswith("Claim rules 1.2.0 and 1.3.0 are measured on every recording") for c in d["caveats"])
    # the documentation states "no recording was made under [claim rules 1.4.0]": the recordings stamped with the current prompt version are none
    assert d["recordingsAtCurrentPromptVersion"] == 0
    assert d["recordingsTotal"] == 36
    # the page labels its two measured columns from the file, so the versions are data, not page text
    assert d["claimRulesMeasured"] == {"flaggedRules120": "1.2.0", "flaggedRules130": "1.3.0"}


def test_placeholder_compliance_reproduces_the_documented_rows(docs):
    d = docs["placeholder_compliance.json"]
    rows = {(r["arm"], r["role"], r["model"]): r for r in d["rows"]}
    # docs/EVALUATION.md second table: council synthesis qwen: 20 runs, 20 outputs, 2 written (10.0%), 15 regenerated (75.0%), 3 fallback (15.0%), 18 numeral, 7 claim-rule
    r = rows[("council", "synthesis", "groq/qwen/qwen3.8-27b")]
    assert (r["runs"], r["outputs"], r["written"], r["regenerated"], r["fallback"], r["numeralRedactions"], r["claimRedactions"]) == (20, 20, 2, 15, 3, 18, 7)
    assert (r["writtenPct"], r["regeneratedPct"], r["fallbackPct"]) == (10.0, 75.0, 15.0)
    # single synthesis: 18 runs, 18 outputs, 3 written (16.7%), 15 regenerated (83.3%), 0 fallback
    s = rows[("single", "synthesis", "groq/qwen/qwen3.8-27b")]
    assert (s["runs"], s["outputs"], s["written"], s["regenerated"], s["fallback"], s["writtenPct"], s["regeneratedPct"]) == (18, 18, 3, 15, 0, 16.7, 83.3)
    # debate: 21 runs, 42 outputs, 26 written (61.9%), 15 regenerated (35.7%), 1 fallback (2.4%), 8 numeral, 158 claim-rule
    db = rows[("council", "debate", "groq/openai/gpt-oss-20b")]
    assert (db["runs"], db["outputs"], db["written"], db["regenerated"], db["fallback"], db["numeralRedactions"], db["claimRedactions"]) == (21, 42, 26, 15, 1, 8, 158)
    assert (db["writtenPct"], db["regeneratedPct"], db["fallbackPct"]) == (61.9, 35.7, 2.4)
    assert len(d["rows"]) == 6


def test_ask_typed_claims_reproduce_the_documented_table(docs):
    d = docs["ask_typed_claims.json"]
    rows = {r["key"]: r for r in d["rows"]}
    # docs/EVALUATION.md third table: old path 12 questions, 5 used as written, 7 degraded, 0 schema-invalid, mean 2.00 calls; new path 12, 12, 0, 0, 2.00
    assert rows["free"] | {"label": ""} == {"key": "free", "label": "", "questions": 12, "written": 5, "degraded": 7, "schemaInvalid": 0, "callsMean": 2.0}
    assert rows["claims"] | {"label": ""} == {"key": "claims", "label": "", "questions": 12, "written": 12, "degraded": 0, "schemaInvalid": 0, "callsMean": 2.0}
    assert d["date"] == "2026-11-23" and d["dateBasis"].startswith("recordedAt")
    assert d["liveCallsUsed"] == 48 and d["liveCallCap"] == 60
    # derived from the stamp each stored answer carries (12 of 12 say 2.0.0 and 1.0.0), and equal to summary.json, which the exporter refuses to disagree with
    assert d["madeUnder"] == {"askPromptVersions": ["2.0.0"], "askClaimRulesVersions": ["1.0.0"], "account": "demo-moderate", "models": ["groq/qwen/qwen3.8-27b"]}
    assert any("made under ask claim rules 1.0.0; the rules in force now are 1.1.0" in c for c in d["caveats"])
    assert not any(ch.isdigit() for c in d["caveats"] for ch in c.replace("1.0.0", "").replace("1.1.0", ""))   # no other figure is typed in a caveat


def test_the_exporter_refuses_a_summary_that_disagrees_with_the_runs(tmp_path, monkeypatch):
    import shutil
    src = os.path.join(ex.HERE, "ask_claims_runs")
    shutil.copytree(src, tmp_path / "ask_claims_runs")
    p = tmp_path / "ask_claims_runs" / "summary.json"
    s = json.loads(p.read_text())
    s["askPromptVersion"] = "9.9.9"
    p.write_text(json.dumps(s))
    monkeypatch.setattr(ex, "HERE", str(tmp_path))
    with pytest.raises(ValueError, match="summary.json says ask prompt 9.9.9"):
        ex._ask()


def test_the_offline_files_say_where_their_date_comes_from(docs):
    assert "docs/EVALUATION.md" in docs["invariants.json"]["dateBasis"]
    assert "docs/research/LOG.md §AI" in docs["placeholder_compliance.json"]["dateBasis"]


def test_a_missing_calls_mean_stays_missing(tmp_path):
    # a value that was not measured is null in the file (the page prints "insufficient data"), never 0
    assert ex._num(None) is None and ex._num(2.0) == 2.0


def test_every_source_exists_and_nothing_depends_on_the_clock(docs):
    for d in docs.values():
        for s in d["source"]:
            assert os.path.exists(os.path.join(ex.REPO, s)), s
    again = ex.build_results()
    assert json.dumps(docs, sort_keys=True) == json.dumps(again, sort_keys=True)


def test_check_passes_on_the_committed_files_and_fails_on_a_changed_one(tmp_path):
    ex.write_results(str(tmp_path))
    assert ex.check_results(str(tmp_path)) == []
    p = tmp_path / "invariants.json"
    d = json.loads(p.read_text())
    d["rows"][0]["runs"] += 1
    p.write_text(json.dumps(d, indent=2, sort_keys=True) + "\n")
    assert ex.check_results(str(tmp_path)) == ["invariants.json differs from what the committed inputs produce"]
    (tmp_path / "ask_typed_claims.json").unlink()
    assert "ask_typed_claims.json is missing" in ex.check_results(str(tmp_path))
    (tmp_path / "stray.json").write_text("{}")
    assert "stray.json is not produced by the exporter" in ex.check_results(str(tmp_path))


def test_result_files_written_by_their_own_commands_are_not_stray(tmp_path):
    # order 2026-12-17: the Ask-the-method and query-plan results have their own commands and --check; the exporter must not call them stray
    ex.write_results(str(tmp_path))
    for name in ("rag_retrieval.json", "rag_answers.json", "query_plan.json", "rag_memory.json"):
        (tmp_path / name).write_text("{}")
    assert ex.check_results(str(tmp_path)) == []
