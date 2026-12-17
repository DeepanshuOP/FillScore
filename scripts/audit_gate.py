#!/usr/bin/env python3
"""Dependency-audit gate for CI.

    python3 scripts/audit_gate.py npm backend          # npm audit (development dependencies included) in that folder
    python3 scripts/audit_gate.py pip ml-service/requirements.lock   # pip-audit on the lock file

Fails (exit 1) on a high or critical npm advisory, or on any pip-audit vulnerability, unless security/audit-allowlist.json
allows it. An allowance applies only while ALL of these hold (so it cannot hide a fixable problem or live forever):
  1. the entry names the advisory id (a GHSA id, or a pip-audit alias) and the ecosystem;
  2. the tool reports NO fix for it (npm fixAvailable false; pip-audit fix_versions empty);
  3. the entry has not expired (`expires`, an ISO date, inclusive);
  4. SECURITY.md contains the id (that is where the reason, "build-time only", is recorded for readers).
When a fix appears or the date passes, the job fails again, which is the signal to upgrade or to review the entry.
Since 2026-12-17 (order, B0b) the gate reads what GitHub's Dependabot reads, so the two cannot disagree: the npm audit includes
development dependencies, EVERY severity fails (a low or moderate advisory is a Dependabot alert too), and COVERED / ALSO below name
each manifest of the repository; `uncovered_manifests` (tested against `git ls-files`) fails when a new one is not named.
Before that, `--omit=dev` and a high-only bar let six open alerts pass as "0 failing".
"""
from __future__ import annotations

import datetime as dt
import json
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
ALLOWLIST = REPO / "security" / "audit-allowlist.json"
FAILING_NPM = {"info", "low", "moderate", "high", "critical"}

# Every manifest GitHub's dependency graph reads in this repository, and which gate invocation (the ones CI runs) reads it.
COVERED = {
    "backend/package-lock.json": "npm backend",
    "frontend/package-lock.json": "npm frontend",
    "mcp-server/package-lock.json": "npm mcp-server",
    "ml-service/requirements.lock": "pip requirements.lock",
}
# Manifests that need no run of their own, each with the reason a test checks (tests/test_audit_gate.py).
ALSO = {
    "ml-service/requirements.txt": "the direct packages; every one is pinned in requirements.lock, which pip-audit reads",
    "packages/fillscore-metrics/pyproject.toml": "declares no dependency (dependencies = [])",
}
_MANIFEST_NAMES = ("package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "Pipfile", "Pipfile.lock", "pyproject.toml")


def _is_manifest(path: str, all_paths: list[str]) -> bool:
    name = path.rsplit("/", 1)[-1]
    folder = path.rsplit("/", 1)[0] + "/" if "/" in path else ""
    if name == "package.json":                        # a package.json beside a lock file is covered by the lock
        return f"{folder}package-lock.json" not in all_paths and f"{folder}npm-shrinkwrap.json" not in all_paths
    if name in _MANIFEST_NAMES:
        return True
    return bool(name.startswith("requirements") and (name.endswith(".txt") or name.endswith(".lock") or name.endswith(".in")))


def uncovered_manifests(paths: list[str]) -> list[str]:
    """Dependency manifests among `paths` (repository-relative, as `git ls-files` prints them) that no gate invocation reads."""
    known = set(COVERED) | set(ALSO)
    return sorted(p for p in paths if _is_manifest(p, paths) and p not in known)


def npm_audit_command() -> list[str]:
    """Development dependencies are audited too: Dependabot alerts on them (vite, the test database driver, glob through ts-node-dev)."""
    return ["npm", "audit", "--json"]


@dataclass
class Result:
    failures: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


def _allowed(entries, ecosystem: str, ids: list[str], has_fix: bool, today: dt.date, security_text: str):
    """Return (allowed, why_not) for one advisory."""
    cands = [e for e in entries if e.get("ecosystem") == ecosystem and e.get("id") in ids]
    if not cands:
        return False, "not in the allowlist"
    e = cands[0]
    if has_fix:
        return False, "a fix is available now"
    if dt.date.fromisoformat(e["expires"]) < today:
        return False, f"allowance expired on {e['expires']}"
    if e["id"] not in security_text:
        return False, "SECURITY.md does not record it"
    return True, e.get("reason", "")


def evaluate_npm(report: dict, entries: list, today: dt.date, security_text: str) -> Result:
    res = Result()
    for name, v in (report.get("vulnerabilities") or {}).items():
        has_fix = bool(v.get("fixAvailable"))
        for via in v.get("via", []):
            if not isinstance(via, dict):
                continue   # a dependent package; the advisory is reported on the package that carries it
            ghsa = (via.get("url") or "").rstrip("/").rsplit("/", 1)[-1]
            sev = via.get("severity", v.get("severity", "")).lower()
            line = f"npm {via.get('name', name)} {sev} {ghsa} fix={'yes' if has_fix else 'no'}"
            if sev not in FAILING_NPM:
                res.notes.append(f"{line} (below the failing level)")
                continue
            ok, why = _allowed(entries, "npm", [ghsa], has_fix, today, security_text)
            if ok:
                res.notes.append(f"{line} allowed: {why}")
            else:
                res.failures.append(f"{line} FAILS: {why}")
    return res


def evaluate_pip(report: dict, entries: list, today: dt.date, security_text: str) -> Result:
    res = Result()
    for dep in report.get("dependencies", []):
        for vuln in dep.get("vulns") or []:
            ids = [vuln["id"], *vuln.get("aliases", [])]
            has_fix = bool(vuln.get("fix_versions"))
            line = f"pip {dep['name']}=={dep['version']} {vuln['id']} fix={'yes' if has_fix else 'no'}"
            ok, why = _allowed(entries, "pip", ids, has_fix, today, security_text)
            if ok:
                res.notes.append(f"{line} allowed: {why}")
            else:
                res.failures.append(f"{line} FAILS: {why}")
    return res


def _load_allow() -> list:
    return json.loads(ALLOWLIST.read_text(encoding="utf-8"))["allow"]


def _json_from(text: str) -> dict:
    return json.loads(text[text.index("{"):])


def main(argv: list[str]) -> int:
    if len(argv) != 2 or argv[0] not in ("npm", "pip"):
        print(__doc__)
        return 2
    kind, target = argv
    security_text = (REPO / "SECURITY.md").read_text(encoding="utf-8")
    today = dt.date.today()
    if kind == "npm":
        proc = subprocess.run(npm_audit_command(), cwd=REPO / target, capture_output=True, text=True)
        if not proc.stdout.strip():
            print(f"npm audit gave no output (exit {proc.returncode}): the gate cannot judge, failing")
            return 1
        res = evaluate_npm(_json_from(proc.stdout), _load_allow(), today, security_text)
    else:
        proc = subprocess.run(["pip-audit", "-r", target, "--no-deps", "--disable-pip", "-f", "json"],
                              capture_output=True, text=True)
        if not proc.stdout.strip():
            print(f"pip-audit gave no output (exit {proc.returncode}): the gate cannot judge, failing")
            return 1
        res = evaluate_pip(_json_from(proc.stdout), _load_allow(), today, security_text)
    for n in res.notes:
        print(n)
    for f in res.failures:
        print(f)
    print(f"{kind} audit gate: {'FAIL' if res.failures else 'ok'} ({len(res.failures)} failing, {len(res.notes)} noted)")
    return 1 if res.failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
