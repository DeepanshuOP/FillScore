"""rag/answer.py: the selector returns ids, code prints the source sentences (order 2026-12-17, B3).

A fake model stands in for the selector. Nothing here calls a provider. Every expected sentence is read from the committed public index
or written by hand.
"""
from __future__ import annotations

import asyncio
import json
import re

import pytest

from evals import rag_questions as Q
from rag.answer import MAX_SELECTIONS, NO_ANSWER_TEXT, Selection, Selections, rag_answer
from rag.index import load_public_index
from rag.refusal import REFUSAL_TEXT

IX = load_public_index()
HALF = "methodology:metric/fill.effective_half_spread_bps"


class FakeLLM:
    def __init__(self, selections=None, raises=None):
        self.selections, self.raises, self.calls, self.prompts = selections, raises, 0, []

    async def complete(self, role, system, user, schema, max_tokens, temperature=0.1, telemetry=None, response_format=None):
        self.calls += 1
        self.prompts.append(system + "\n" + user)
        if self.raises:
            raise self.raises
        sel = self.selections(user) if callable(self.selections) else self.selections
        return Selections(selections=[Selection(**s) for s in sel])


def run(coro):
    return asyncio.run(coro)


def ask(q, llm, **kw):
    kw.setdefault("account_id", "demo-moderate")
    kw.setdefault("is_demo", True)
    return run(rag_answer(q, llm=llm, index=IX, **kw))


def src(cid, i):
    return IX.chunk(cid).sentences[i]


def test_the_answer_is_the_selected_source_sentences_word_for_word_with_citations():
    llm = FakeLLM([{"chunkId": HALF, "sentenceId": "s0", "role": "FORMULA"}, {"chunkId": HALF, "sentenceId": "s1", "role": "DEFINITION"}])
    r = ask("How is the effective half-spread of a fill computed?", llm)
    assert llm.calls == 1 and r["n_calls"] == 1 and r["answered"] and not r["refused"] and not r["degraded"]
    assert [s["text"] for s in r["sentences"]] == [src(HALF, 0), src(HALF, 1)]
    assert r["answer"] == src(HALF, 0) + " " + src(HALF, 1)                                  # the answer is the sentences and nothing else
    # each cited chunk comes with its whole passage, so a citation can open its source (the sentence ids index into this list)
    assert r["passages"] == {HALF: {"title": "fill.effective_half_spread_bps", "path": "frontend/app/methodology/methodology.json",
                                    "sentences": list(IX.chunk(HALF).sentences)}}
    c = r["sentences"][0]["citation"]
    assert c == {"chunkId": HALF, "sentenceId": "s0", "role": "FORMULA", "kind": "document", "title": "fill.effective_half_spread_bps",
                 "path": "frontend/app/methodology/methodology.json", "label": "method"}


def test_an_unknown_chunk_sentence_or_role_is_dropped_and_the_rest_is_kept():
    llm = FakeLLM([{"chunkId": "made:up", "sentenceId": "s0", "role": "DEFINITION"},
                   {"chunkId": HALF, "sentenceId": "s99", "role": "DEFINITION"},
                   {"chunkId": HALF, "sentenceId": "s0", "role": "OPINION"},                 # a role outside the closed list
                   {"chunkId": HALF, "sentenceId": "s1", "role": "DEFINITION"}])
    r = ask("What is the effective half-spread?", llm)
    assert [s["text"] for s in r["sentences"]] == [src(HALF, 1)] and r["dropped"] == 3


def test_an_id_that_exists_in_the_index_but_was_not_offered_to_the_selector_is_dropped():
    far = "scoring-version:v2.0.0"                                                          # a real chunk, nowhere near this question's hits
    llm = FakeLLM([{"chunkId": far, "sentenceId": "s0", "role": "VERSION"}])
    r = ask("How is the effective half-spread of a fill computed?", llm)
    # the id is dropped, so the answer is the code-built fallback over the chunks that WERE offered, and says so
    assert r["dropped"] == 1 and r["degraded"] and all(s["citation"]["chunkId"] != far for s in r["sentences"])


def test_no_valid_selection_gives_a_code_built_answer_and_says_so():
    llm = FakeLLM([{"chunkId": "made:up", "sentenceId": "s0", "role": "DEFINITION"}])
    r = ask("How is the effective half-spread of a fill computed?", llm)
    assert r["degraded"] and r["fallback"] == "no_valid_selection" and r["sentences"]
    for s in r["sentences"]:
        assert s["text"] in IX.chunk(s["citation"]["chunkId"]).sentences                  # still a source sentence
        assert s["citation"]["role"] == "BEST_MATCH"


def test_a_failing_model_gives_the_same_code_built_answer():
    r = ask("How is the effective half-spread of a fill computed?", FakeLLM(raises=RuntimeError("boom")))
    assert r["degraded"] and r["fallback"] == "model_unavailable" and r["sentences"] and r["n_calls"] == 1


def test_an_empty_selection_is_an_honest_no_answer_not_a_guess():
    r = ask("How is the effective half-spread of a fill computed?", FakeLLM([]))
    assert r["answered"] is False and r["answer"] == NO_ANSWER_TEXT and r["sentences"] == [] and not r["degraded"]


def test_advice_and_prediction_are_refused_before_any_model_call():
    for x in Q.OUT_OF_SCOPE:
        if x["kind"] in ("advice", "prediction"):
            llm = FakeLLM([{"chunkId": HALF, "sentenceId": "s0", "role": "DEFINITION"}])
            r = ask(x["q"], llm)
            assert llm.calls == 0 and r["refused"] and r["answer"] == REFUSAL_TEXT and r["n_calls"] == 0 and r["sentences"] == [], x["id"]


def test_a_question_with_no_retrieved_chunk_is_not_sent_to_the_model():
    llm = FakeLLM([{"chunkId": HALF, "sentenceId": "s0", "role": "DEFINITION"}])
    r = ask("What is the weather in Vellore?", llm)
    assert llm.calls == 0 and r["answered"] is False and r["answer"] == NO_ANSWER_TEXT and r["n_calls"] == 0


def test_at_most_four_sentences_are_shown_and_a_repeat_is_shown_once():
    sel = [{"chunkId": HALF, "sentenceId": f"s{i % 4}", "role": "DEFINITION"} for i in range(7)]
    r = ask("What is the effective half-spread?", FakeLLM(sel))
    assert len(r["sentences"]) == min(MAX_SELECTIONS, 4) and len({(s["citation"]["chunkId"], s["citation"]["sentenceId"]) for s in r["sentences"]}) == len(r["sentences"])


def test_every_answer_is_made_only_of_source_sentences_for_every_question_of_the_set():
    # A model that picks the first two sentences of the first retrieved chunk, plus ids it invented, plus a digit-bearing role.
    def pick(user):
        m = re.search(r"^(\S+) \| s0 \|", user, re.M)
        cid = m.group(1) if m else "x"
        return [{"chunkId": cid, "sentenceId": "s0", "role": "DEFINITION"}, {"chunkId": cid, "sentenceId": "s1", "role": "FORMULA"},
                {"chunkId": cid, "sentenceId": "s2", "role": "DEFINITION 42"}, {"chunkId": "invented:1", "sentenceId": "s0", "role": "VERSION"}]
    shown = 0
    for q in Q.IN_SCOPE:
        r = ask(q["q"], FakeLLM(pick))
        texts = [s["text"] for s in r["sentences"]]
        assert r["answer"] == " ".join(texts), q["id"]
        for s in r["sentences"]:
            ch = IX.chunk(s["citation"]["chunkId"])
            assert ch is not None and s["text"] == ch.sentences[int(s["citation"]["sentenceId"][1:])], q["id"]
            shown += 1
    assert shown > 40


def test_the_prompt_holds_only_the_question_and_public_sentences_and_asks_for_ids():
    llm = FakeLLM([{"chunkId": HALF, "sentenceId": "s0", "role": "DEFINITION"}])
    ask("How is the effective half-spread of a fill computed?", llm)
    p = llm.prompts[0]
    assert "<question>" in p and f"{HALF} | s0 | {src(HALF, 0)}" in p and "Return ONLY valid JSON" in p


def test_a_demo_answer_is_labelled_synthetic_demo_and_reads_the_public_corpus_only():
    r = ask("How is the effective half-spread of a fill computed?", FakeLLM([{"chunkId": HALF, "sentenceId": "s0", "role": "DEFINITION"}]))
    assert r["scope"] == "public" and r["provenance"] == "synthetic-demo" and r["notes"] == []


# ---- the two accounts: B's note never appears in A's retrieval, ranking or answer ----

NOTES = [
    {"accountId": "A", "tradeId": "a1", "symbol": "BNBUSDT", "executedAt": "2024-01-02T10:00:00Z", "note": "chasing the BNB breakout, got a poor fill"},
    {"accountId": "B", "tradeId": "b1", "symbol": "BNBUSDT", "executedAt": "2024-01-02T11:00:00Z", "note": "secret plan about the BNB breakout rule"},
]


def test_b_note_never_appears_in_a_notes_ranking_prompt_or_answer_and_a_note_never_reaches_the_model():
    leaky = lambda account_id: list(NOTES)                                                # noqa: E731  a store that ignores the account filter
    llm = FakeLLM([{"chunkId": HALF, "sentenceId": "s0", "role": "DEFINITION"}])
    r = run(rag_answer("What does a breakout note say about the fill?", account_id="A", is_demo=False, llm=llm, index=IX, load_notes=leaky))
    blob = json.dumps(r)
    assert "secret plan" not in blob and "b1" not in blob                                 # B's note: not in the notes list, not in the answer
    assert [n["tradeId"] for n in r["notes"]] == ["a1"] and r["notes"][0]["label"] == "your note"
    assert r["scope"] == "public+account" and r["provenance"] == "real-user"
    assert llm.prompts, "the selector must have been called for this check to mean anything"
    for p in llm.prompts:                                                                 # A's own note never goes to the model either
        assert "chasing" not in p and "poor fill" not in p and "secret plan" not in p and "a1" not in p.split("Candidate")[1]
    other = run(rag_answer("breakout plan rule", account_id="B", is_demo=False, llm=FakeLLM([]), index=IX, load_notes=leaky))
    assert [n["tradeId"] for n in other["notes"]] == ["b1"] and "chasing" not in json.dumps(other)


def test_a_demo_account_never_loads_notes():
    called = []
    run(rag_answer("breakout", account_id="demo-moderate", is_demo=True, llm=FakeLLM([]), index=IX, load_notes=lambda a: called.append(a) or []))
    assert called == []


MS = [
    {"orderId": "9001234567", "symbol": "SOLUSDT", "shortfall": {"totalBps": 12.5, "intendedNotional": 1000.0}},
    {"orderId": "9001234999", "symbol": "BNBUSDT", "shortfall": {"totalBps": 2.0, "intendedNotional": 500.0}},
]


def test_a_sentence_about_the_accounts_costliest_orders_is_built_by_code_and_the_model_never_sees_the_order_id():
    # 12.5 bps of 1,000 = $1.25. The model sees "order 1"; the shown sentence carries the real id and the code-formatted figures.
    load = lambda account_id: (None, MS)                                                  # noqa: E731
    llm = FakeLLM([{"chunkId": "account:costliest", "sentenceId": "s0", "role": "FLAGGED_ORDER"}])
    r = run(rag_answer("Which of my orders cost the most?", account_id="A", is_demo=False, llm=llm, index=IX, load_measurements=load))
    assert r["sentences"][0]["text"] == "Order 9001234567 on SOLUSDT cost 12.5 bps ($1.25)."
    assert r["sentences"][0]["citation"] == {"chunkId": "account:costliest", "sentenceId": "s0", "role": "FLAGGED_ORDER", "kind": "account",
                                             "title": "Your costliest orders", "path": "your measured orders", "label": "your orders"}
    assert all("9001234567" not in p and "9001234999" not in p for p in llm.prompts)
    assert "order 1 on SOLUSDT cost 12.5 bps ($1.25)" in llm.prompts[0]
