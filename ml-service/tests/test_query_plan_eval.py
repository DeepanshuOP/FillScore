"""F03 evaluation: the metric functions by hand, the committed question set, and the --check exit codes. No model is called: the runs file
holds replies recorded by the parent (evals/query_plan_runs/runs.json); a test builds its own tiny runs file."""
from __future__ import annotations

import json

import pytest

from evals import query_plan_eval as E
from evals import query_plan_questions as Q
from query_plan.validator import validate_reply

NOW = E.EVAL_NOW

# four questions: two plans, two refusals
GOLD = [{"plan": {"symbol": "SOLUSDT"}},
        {"plan": {"side": "SELL", "sort": {"by": "total_bps", "direction": "desc"}}},
        {"refusal": "not_about_orders"},
        {"refusal": "forward_looking"}]


def test_the_metrics_by_hand_on_four_replies():
    replies = [{"symbol": "SOLUSDT", "limit": 20},                         # valid, equals gold once the default limit is filled in
               {"side": "BUY"},                                           # valid plan, wrong side
               {"refuse": True, "reason": "not_about_orders"},            # valid refusal, the gold reason
               {"refuse": True, "reason": "advice"}]                      # valid refusal, another reason
    # validity 4/4 = 1.0; exact = replies 1 and 3 = 2/4 = 0.5; refusal correct: both gold refusals were answered with a valid refusal = 2/2 = 1.0
    assert E.validity_rate(replies, NOW) == 1.0
    assert E.exact_match_rate(replies, GOLD, NOW) == 0.5
    assert E.refusal_correct_rate(replies, GOLD, NOW) == 1.0


def test_the_metrics_by_hand_when_replies_are_wrong_or_broken():
    replies = ["RouterExhausted",                                          # an error class: invalid
               {"side": "SELL", "sort": {"by": "total_bps", "direction": "desc"}, "limit": 20},   # valid and exact
               {"symbol": "SOLUSDT"},                                     # a plan where a refusal was due: valid, not exact, not a correct refusal
               {"refuse": True, "reason": "x"}]                           # an unknown reason: invalid
    # validity: replies 2 and 3 = 2/4 = 0.5; exact: reply 2 = 1/4 = 0.25; refusal correct: 0 of 2 gold refusals = 0.0
    assert E.validity_rate(replies, NOW) == 0.5
    assert E.exact_match_rate(replies, GOLD, NOW) == 0.25
    assert E.refusal_correct_rate(replies, GOLD, NOW) == 0.0
    assert E.validity_rate([], NOW) is None and E.refusal_correct_rate(replies[:2], GOLD[:2], NOW) is None


def test_a_reply_with_a_future_window_is_not_valid_so_it_cannot_match():
    future = {"symbol": "SOLUSDT", "window": {"from": "2026-12-01T00:00:00Z", "to": "2027-01-01T00:00:00Z"}}
    assert E.validity_rate([future], NOW) == 0.0
    assert E.exact_match_rate([future], [{"plan": {"symbol": "SOLUSDT", "window": future["window"]}}], NOW) == 0.0


def test_the_committed_question_set_is_big_enough_and_its_gold_is_valid():
    assert len(Q.IN_SCOPE) >= 20 and len(Q.OUT_OF_SCOPE) >= 5
    ids = [q["id"] for q in Q.IN_SCOPE + Q.OUT_OF_SCOPE]
    assert len(ids) == len(set(ids))
    plans = []
    for q in Q.IN_SCOPE:
        kind, plan, reason = validate_reply(q["gold"], NOW)
        assert kind == "plan", (q["id"], reason)
        plans.append(plan)
    from query_plan.schema import REFUSAL_REASONS
    assert all(q["gold_reason"] in REFUSAL_REASONS for q in Q.OUT_OF_SCOPE)
    # every filter, every cost metric and operator, both thresholds, every sort key and a window are asked at least once
    assert {p.symbol for p in plans if p.symbol} and {p.side for p in plans} >= {"BUY", "SELL"}
    assert {p.order_type for p in plans} >= {"MARKET", "LIMIT"} and any(p.status for p in plans) and any(p.size_bucket for p in plans)
    assert any(p.utc_hour_from is not None for p in plans) and any(p.window for p in plans)
    assert {p.cost.metric for p in plans if p.cost} == {"total_bps", "execution_bps", "fees_bps"}
    assert {p.cost.op for p in plans if p.cost} == {"gt", "lt"} and {p.cost.versus for p in plans if p.cost} == {"median", "fixed_bps"}
    assert {p.sort.by for p in plans if p.sort} == {"total_bps", "cost_usd", "notional", "time"} and {p.sort.direction for p in plans if p.sort} == {"asc", "desc"}
    assert any(p.limit != 20 for p in plans)
    # the combination of the brief
    assert any(q["q"] == "Market orders on SOL at night that cost more than the median" for q in Q.IN_SCOPE)


def _full_runs(tmp_path):
    runs = []
    for q in Q.IN_SCOPE:
        runs.append({"id": q["id"], "question": q["q"], "reply": q["gold"], "telemetry": []})
    for q in Q.OUT_OF_SCOPE:
        runs.append({"id": q["id"], "question": q["q"], "reply": {"refuse": True, "reason": q["gold_reason"]}, "telemetry": []})
    p = tmp_path / "runs.json"
    p.write_text(json.dumps({"runs": runs}))
    return p


@pytest.fixture
def paths(tmp_path, monkeypatch):
    monkeypatch.setattr(E, "RUNS_PATH", str(tmp_path / "none" / "runs.json"))
    monkeypatch.setattr(E, "RESULT_PATH", str(tmp_path / "query_plan.json"))
    return tmp_path


def test_without_a_recorded_run_check_passes_and_write_fails(paths, capsys):
    assert E.main(["--check"]) == 0
    assert "no recorded run" in capsys.readouterr().out
    assert E.main([]) == 1
    assert not (paths / "query_plan.json").exists()


def test_write_then_check_then_a_changed_file_fails(paths, monkeypatch, capsys):
    monkeypatch.setattr(E, "RUNS_PATH", str(_full_runs(paths)))
    assert E.main([]) == 0
    first = (paths / "query_plan.json").read_text()
    doc = json.loads(first)
    n_in, n_out = len(Q.IN_SCOPE), len(Q.OUT_OF_SCOPE)
    assert doc["questions"] == n_in + n_out and doc["recorded"] == n_in + n_out
    assert doc["validityRate"] == 1.0 and doc["exactMatchRate"] == 1.0 and doc["refusalCorrectRate"] == 1.0
    assert doc["counts"] == {"valid": n_in + n_out, "exact": n_in + n_out, "goldRefusals": n_out, "refusalsAnswered": n_out}
    assert doc["versions"]["queryPlanPromptVersion"] == E.QUERY_PLAN_PROMPT_VERSION and doc["rows"][0]["reply"] == Q.IN_SCOPE[0]["gold"]      # the reply verbatim
    assert E.main([]) == 0 and (paths / "query_plan.json").read_text() == first                                          # deterministic
    capsys.readouterr()
    assert E.main(["--check"]) == 0 and "current" in capsys.readouterr().out
    (paths / "query_plan.json").write_text(first.replace('"exactMatchRate": 1.0', '"exactMatchRate": 0.5'))
    assert E.main(["--check"]) == 1 and "stale" in capsys.readouterr().out


def test_a_partial_run_is_scored_over_the_recorded_questions_only(paths, monkeypatch):
    runs = json.loads(open(_full_runs(paths)).read())
    runs["runs"] = runs["runs"][:2] + [{"id": Q.OUT_OF_SCOPE[0]["id"], "question": "q", "reply": "RouterExhausted", "telemetry": []}]
    p = paths / "partial.json"
    p.write_text(json.dumps(runs))
    monkeypatch.setattr(E, "RUNS_PATH", str(p))
    assert E.main([]) == 0
    doc = json.loads((paths / "query_plan.json").read_text())
    # 3 recorded: two exact plans, one error class where a refusal was due -> validity 2/3, exact 2/3, refusal correct 0/1
    assert doc["recorded"] == 3 and doc["validityRate"] == round(2 / 3, 6) and doc["exactMatchRate"] == round(2 / 3, 6) and doc["refusalCorrectRate"] == 0.0
    bad = [r for r in doc["rows"] if r["id"] == Q.OUT_OF_SCOPE[0]["id"]][0]
    assert bad["reply"] == "RouterExhausted" and bad["valid"] is False and bad["exact"] is False
