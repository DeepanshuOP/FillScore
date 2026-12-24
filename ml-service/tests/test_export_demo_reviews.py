"""The demo answers the site stores for this service (frontend/app/lib/demo/answers/{reviews,sample-check}.json) equal what the code gives
now. A failure means a stored answer went stale: run scripts/export_demo_reviews.py and commit the result with the change."""
import json

from scripts.export_demo_reviews import OUT, ROOT, differing, review_events


def test_the_stored_answers_equal_what_the_code_gives():
    assert differing() == []


def test_a_changed_stored_answer_is_found(tmp_path):
    for name in ("reviews.json", "sample-check.json"):
        (tmp_path / name).write_text((OUT / name).read_text(encoding="utf-8"), encoding="utf-8")
    doc = json.loads((tmp_path / "reviews.json").read_text(encoding="utf-8"))
    doc["demo-moderate"][0]["data"]["scope"]["symbolFills"] += 1
    (tmp_path / "reviews.json").write_text(json.dumps(doc), encoding="utf-8")
    assert differing(tmp_path) == ["reviews.json"]


def test_a_review_is_the_recorded_run_unchanged():
    events = review_events("demo-moderate")
    # the order the live stream sent on 2026-12-24: scope, four specialists, the debate, the synthesis, the gate, the cited values, the result
    assert [e["event"] for e in events] == ["scope", *["agent_done"] * 4, "debate_done", "synthesis_done", "gate_done", "cited_values", "complete"]
    # demo_v2/out/demo-moderate/trades.json: 607 fills, 344 of them BTCUSDT
    assert events[0]["data"]["scope"] == {"symbol": "BTCUSDT", "symbolFills": 344, "accountFills": 607}
    recorded = json.loads((ROOT / "demo_runs" / "demo-moderate.json").read_text(encoding="utf-8"))["council_result"]
    assert {k: v for k, v in events[-1]["data"].items() if k != "cached"} == {k: v for k, v in recorded.items() if k != "cached"}
