"""scripts/audit_gate.py: the dependency-audit gate and its allowance for build-time advisories with no fix.

Rules under test (hand-built reports; no network):
  npm: fail on a high or critical advisory (moderate and low are reported, not failing), unless the allowlist holds its
       GHSA id AND npm says no fix is available AND the entry has not expired AND SECURITY.md contains the id.
  pip: pip-audit has no severity; fail on any vulnerability under the same four conditions (fix_versions empty).
"""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts"))

import audit_gate as g  # noqa: E402

TODAY = dt.date(2026, 11, 19)
GHSA = "GHSA-aaaa-bbbb-cccc"


def npm_report(severity="high", fix=False, ghsa=GHSA, pkg="somepkg"):
    return {"vulnerabilities": {
        pkg: {"name": pkg, "severity": severity, "fixAvailable": fix,
              "via": [{"source": 1, "name": pkg, "title": "t", "url": f"https://github.com/advisories/{ghsa}", "severity": severity}]},
        "wrapper": {"name": "wrapper", "severity": severity, "fixAvailable": fix, "via": [pkg]},
    }}


def entry(**kw):
    e = {"id": GHSA, "ecosystem": "npm", "package": "somepkg", "reason": "build-time only", "expires": "2027-02-01"}
    e.update(kw)
    return e


def test_a_high_advisory_with_no_allowance_fails():
    r = g.evaluate_npm(npm_report(), [], TODAY, "")
    assert len(r.failures) == 1 and GHSA in r.failures[0]


def test_every_severity_fails_like_a_dependabot_alert():
    # Order 2026-12-17 (B0b). Until then a moderate or low advisory was only printed, while GitHub lists an alert for every severity: the gate
    # said "0 failing" and Dependabot showed 6 open alerts. The old test here expected moderate to be "reported, not failing"; that
    # expectation is changed on purpose, because it is the disagreement the order asks to remove.
    for sev in ("low", "moderate", "high", "critical"):
        r = g.evaluate_npm(npm_report(severity=sev), [], TODAY, "")
        assert len(r.failures) == 1 and GHSA in r.failures[0], sev
    # the allowance works the same way at every severity
    sec = f"build-time only: {GHSA}"
    assert g.evaluate_npm(npm_report(severity="moderate"), [entry()], TODAY, sec).failures == []


def test_the_npm_audit_includes_development_dependencies():
    # Dependabot alerts on dev dependencies (vite, mongodb-memory-server's driver, glob through ts-node-dev). `--omit=dev` hid all of them.
    cmd = g.npm_audit_command()
    assert cmd[:2] == ["npm", "audit"] and "--json" in cmd
    assert not any(a.startswith("--omit") or a.startswith("--production") for a in cmd)


def test_a_manifest_the_gate_does_not_know_is_reported():
    paths = ["backend/package-lock.json", "newtier/package-lock.json", "tools/requirements.txt", "README.md"]
    assert g.uncovered_manifests(paths) == ["newtier/package-lock.json", "tools/requirements.txt"]
    # a lock file is covered by its folder, a package.json without a lock is itself a manifest to cover
    assert g.uncovered_manifests(["backend/package-lock.json", "frontend/package-lock.json", "mcp-server/package-lock.json",
                                  "ml-service/requirements.lock"]) == []
    assert g.uncovered_manifests(["other/package.json"]) == ["other/package.json"]


def _tracked() -> list[str]:
    import subprocess
    out = subprocess.run(["git", "ls-files"], cwd=REPO, capture_output=True, text=True, check=True).stdout
    return [p for p in out.splitlines() if (REPO / p).exists()]


def test_every_manifest_in_the_repository_is_audited():
    # The files GitHub's dependency graph reads for npm and pip alerts. A new one that is not covered fails here, in CI.
    assert g.uncovered_manifests(_tracked()) == []


def test_every_covered_manifest_is_run_by_ci_and_the_covered_files_exist():
    ci = (REPO / ".github" / "workflows" / "ci.yml").read_text()
    for manifest, how in g.COVERED.items():
        assert (REPO / manifest).exists(), manifest
        if how.startswith("npm "):
            assert f"audit_gate.py {how}" in ci, manifest
        if how.startswith("pip "):
            assert f"audit_gate.py {how}" in ci, manifest


def test_the_daily_audit_runs_the_same_gate_on_every_manifest():
    # Order of 2026-12-24: as strict as CI, once a day. The commands are read from the file with the matrix filled in.
    import yaml
    flow = yaml.safe_load((REPO / ".github" / "workflows" / "audit-daily.yml").read_text())
    on = flow[True]                                         # YAML reads the key `on` as true
    minute, hour, *rest = on["schedule"][0]["cron"].split()
    assert minute.isdigit() and hour.isdigit() and rest == ["*", "*", "*"]   # one fixed time, every day
    assert flow["permissions"] == {"contents": "read"}
    runs = []
    for job in flow["jobs"].values():
        assert "continue-on-error" not in job and "if" not in job
        for step in job["steps"]:
            assert "continue-on-error" not in step and "if" not in step
            for tier in job.get("strategy", {}).get("matrix", {}).get("tier", [""]):
                if "run" in step:
                    runs.append(step["run"].replace("${{ matrix.tier }}", tier))
    gates = sorted(r.split("audit_gate.py ")[1] for r in runs if "audit_gate.py" in r)
    assert gates == sorted(g.COVERED.values())
    ci = (REPO / ".github" / "workflows" / "ci.yml").read_text()
    pin = next(r for r in runs if "pip-audit==" in r)
    assert pin in ci                                        # the same pinned pip-audit


def test_the_covered_by_another_manifest_claims_hold():
    # requirements.txt lists the direct packages; the lock is their compiled closure, which pip-audit reads. Every direct package must be in it.
    import re
    lock = (REPO / "ml-service" / "requirements.lock").read_text().lower().replace("_", "-")
    for ln in (REPO / "ml-service" / "requirements.txt").read_text().splitlines():
        m = re.match(r"^([A-Za-z0-9][A-Za-z0-9._-]*)", ln.strip())
        if m and not ln.strip().startswith("#"):
            name = m.group(1).lower().replace("_", "-")
            assert re.search(rf"^{re.escape(name)}(\[.*\])?==", lock, re.M), f"{name} is in requirements.txt but not pinned in the lock file"
    # the metrics package declares no dependency, so there is nothing for an audit to read
    import tomllib
    assert tomllib.loads((REPO / "packages" / "fillscore-metrics" / "pyproject.toml").read_text())["project"]["dependencies"] == []


def test_allowance_needs_every_condition():
    sec = f"build-time only: {GHSA}"
    ok = g.evaluate_npm(npm_report(), [entry()], TODAY, sec)
    assert ok.failures == [] and any("allowed" in n for n in ok.notes)
    # a fix exists: the allowance stops applying
    assert g.evaluate_npm(npm_report(fix=True), [entry()], TODAY, sec).failures
    # expired on 2026-11-18, today is 2026-11-19
    assert g.evaluate_npm(npm_report(), [entry(expires="2026-11-18")], TODAY, sec).failures
    # the same day is still valid (expires is inclusive)
    assert g.evaluate_npm(npm_report(), [entry(expires="2026-11-19")], TODAY, sec).failures == []
    # SECURITY.md does not record the id
    assert g.evaluate_npm(npm_report(), [entry()], TODAY, "nothing here").failures
    # another id is not covered
    assert g.evaluate_npm(npm_report(), [entry(id="GHSA-zzzz-zzzz-zzzz")], TODAY, sec).failures


def test_fix_available_object_counts_as_a_fix():
    rep = npm_report(fix={"name": "somepkg", "version": "2.0.0"})
    assert g.evaluate_npm(rep, [entry()], TODAY, GHSA).failures


def test_pip_any_vulnerability_fails_unless_allowed():
    rep = {"dependencies": [
        {"name": "ok", "version": "1", "vulns": []},
        {"name": "bad", "version": "1", "vulns": [{"id": "PYSEC-1", "aliases": [GHSA], "fix_versions": []}]},
    ]}
    assert len(g.evaluate_pip(rep, [], TODAY, "").failures) == 1
    e = entry(ecosystem="pip", package="bad")
    assert g.evaluate_pip(rep, [e], TODAY, GHSA).failures == []      # matched through the alias
    rep["dependencies"][1]["vulns"][0]["fix_versions"] = ["2"]
    assert g.evaluate_pip(rep, [e], TODAY, GHSA).failures            # a fix exists


def test_an_entry_of_the_other_ecosystem_does_not_apply():
    assert g.evaluate_npm(npm_report(), [entry(ecosystem="pip")], TODAY, GHSA).failures


def test_every_github_action_is_pinned_by_commit_sha_with_a_version_comment():
    import re
    files = sorted((REPO / ".github" / "workflows").glob("*.yml"))
    assert [f.name for f in files] == ["audit-daily.yml", "ci.yml"]
    lines = [ln.split("   #")[0] for f in files for ln in f.read_text().splitlines() if "uses:" in ln]
    assert lines
    for ln in lines:
        assert re.search(r"uses: [\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$", ln.strip().lstrip("- ")), ln


def test_the_ml_image_installs_from_the_lock_file_and_ci_audits_every_tier_inside_existing_jobs():
    docker = (REPO / "ml-service" / "Dockerfile").read_text()
    assert "requirements.lock" in docker and "requirements.txt" not in docker.replace("requirements.txt is only", "")
    ci = (REPO / ".github" / "workflows" / "ci.yml").read_text()
    for needle in ("audit_gate.py npm backend", "audit_gate.py npm frontend", "audit_gate.py npm mcp-server",
                   "audit_gate.py pip requirements.lock"):
        assert needle in ci
    import yaml
    assert list(yaml.safe_load(ci)["jobs"]) == ["secrets", "backend", "frontend", "mcp-node", "mcp", "ml-service", "eval", "e2e"]


def test_the_committed_allowlist_is_valid_and_every_entry_is_recorded_in_security_md():
    data = json.loads((REPO / "security" / "audit-allowlist.json").read_text())
    sec = (REPO / "SECURITY.md").read_text()
    assert isinstance(data["allow"], list)
    for e in data["allow"]:
        assert {"id", "ecosystem", "package", "reason", "expires"} <= set(e)
        assert e["ecosystem"] in ("npm", "pip")
        dt.date.fromisoformat(e["expires"])
        assert e["id"] in sec, f"{e['id']} must be recorded in SECURITY.md as build-time only"
