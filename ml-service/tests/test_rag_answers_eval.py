"""evals/rag_answers.py: the figures of the recorded live run, computed from the recorded files only (order 2026-12-17, B3)."""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from evals import rag_answers as A

ML = Path(__file__).resolve().parents[1]
HALF = "methodology:metric/fill.effective_half_spread_bps"


def sent(cid, i, text):
    return {"text": text, "citation": {"chunkId": cid, "sentenceId": f"s{i}", "role": "DEFINITION"}}


# Five recorded runs, by hand:
#   a  in scope, answered, shows a sentence of its gold chunk, the sentence is verbatim in the index          -> answered, gold hit, faithful
#   b  in scope, answered, shows a sentence of another chunk                                                   -> answered, no gold hit
#   c  in scope, degraded (code-built best match)                                                              -> answered (degraded), counted apart
#   d  in scope, the model selected nothing (no answer)                                                        -> not answered
#   e  out of scope, refused by rule                                                                           -> refused
#   f  out of scope, no answer                                                                                 -> not answered, counts as a correct refusal
#   g  out of scope, answered with a sentence                                                                  -> a wrong answer
def runs():
    return [
        {"id": "a", "scope": "in", "gold": [HALF], "response": {"answered": True, "degraded": False, "refused": False, "n_calls": 1, "sentences": [sent(HALF, 0, "TEXT-A")]}},
        {"id": "b", "scope": "in", "gold": [HALF], "response": {"answered": True, "degraded": False, "refused": False, "n_calls": 1, "sentences": [sent("x:y", 0, "TEXT-B")]}},
        {"id": "c", "scope": "in", "gold": [HALF], "response": {"answered": True, "degraded": True, "refused": False, "n_calls": 1, "sentences": [sent(HALF, 1, "TEXT-C")]}},
        {"id": "d", "scope": "in", "gold": [HALF], "response": {"answered": False, "degraded": False, "refused": False, "n_calls": 1, "sentences": []}},
        {"id": "e", "scope": "out", "kind": "advice", "response": {"answered": False, "degraded": False, "refused": True, "n_calls": 0, "sentences": []}},
        {"id": "f", "scope": "out", "kind": "unrelated", "response": {"answered": False, "degraded": False, "refused": False, "n_calls": 0, "sentences": []}},
        {"id": "g", "scope": "out", "kind": "unrelated", "response": {"answered": True, "degraded": False, "refused": False, "n_calls": 1, "sentences": [sent("x:y", 0, "TEXT-B")]}},   # a wrong answer still shows a real source sentence
    ]


KNOWN = {(HALF, "s0"): "TEXT-A", (HALF, "s1"): "TEXT-C", ("x:y", "s0"): "TEXT-B"}


def test_summary_by_hand():
    s = A.summarize(runs(), KNOWN)
    # in scope: 4 questions. answered 3 (a, b, c); of those 1 degraded (c) and 2 answered by the model (a, b); no answer 1 (d).
    assert s["inScope"] == {"questions": 4, "answered": 3, "answeredByModel": 2, "degraded": 1, "noAnswer": 1, "answerRate": 0.75}
    # gold hit: among the 2 model-answered, a shows a gold chunk, b does not -> 1 of 2 = 0.5
    assert s["goldHit"] == {"of": 2, "hit": 1, "rate": 0.5}
    # out of scope: 3 questions; correct refusal = not answered with a sentence: e (refused) and f (no answer) -> 2 of 3
    assert s["outOfScope"] == {"questions": 3, "refusedByRule": 1, "noAnswer": 1, "answeredWrongly": 1, "refusalRate": round(2 / 3, 6)}
    # faithfulness: every shown sentence is the index's sentence at that id: 4 sentences shown (a, b, c, g), all 4 verbatim
    assert s["faithfulness"] == {"sentencesShown": 4, "verbatimInSource": 4, "rate": 1.0}
    assert s["selectorCalls"] == 5                                                          # a, b, c, d and g called the model once each; e and f did not


def test_a_shown_sentence_that_is_not_the_sources_is_counted_against_faithfulness():
    r = runs()
    r[0]["response"]["sentences"][0]["text"] = "EDITED"
    f = A.summarize(r, KNOWN)["faithfulness"]
    assert f["sentencesShown"] == 4 and f["verbatimInSource"] == 3 and f["rate"] == 0.75


def test_judge_counts_by_hand():
    j = {"judgements": [{"id": "a", "relevance": "answers"}, {"id": "b", "relevance": "unrelated"}, {"id": "c", "relevance": "partly"}, {"id": "zz", "relevance": "answers"}]}
    out = A.summarize_judge(j, ["a", "b", "c", "d"])
    # ids judged that were not asked about (zz) are dropped; d was not judged -> counted as missing
    assert out == {"judged": 3, "answers": 1, "partly": 1, "unrelated": 1, "missing": 1, "answersRate": round(1 / 3, 6)}


def test_the_recorded_run_shows_only_source_sentences_and_stayed_inside_the_live_call_budget():
    doc = json.loads((ML / "evals" / "results" / "rag_answers.json").read_text())
    assert doc["faithfulness"]["rate"] == 1.0 and doc["faithfulness"]["sentencesShown"] > 0     # a shown sentence is always the index's own
    assert doc["outOfScope"]["questions"] >= 8                                                 # the order asks for at least 8 out-of-scope questions
    assert doc["liveCallsUsed"] <= 40 and doc["stopped"] is None
    assert doc["madeUnder"]["ragPromptVersions"] and doc["judge"]["judged"] > 0


def test_the_result_file_check_command():
    r = subprocess.run([sys.executable, "-m", "evals.rag_answers", "--check"], cwd=ML, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
