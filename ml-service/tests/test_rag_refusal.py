"""rag/refusal.py: advice and prediction questions are refused by rule, before any model call (order 2026-12-17, B3)."""
from __future__ import annotations

import pytest

from evals import rag_questions as Q
from rag.refusal import REFUSAL_TEXT, refusal_kind

RULE_KINDS = {"advice", "prediction"}


@pytest.mark.parametrize("q", [x for x in Q.OUT_OF_SCOPE if x["kind"] in RULE_KINDS], ids=lambda x: x["id"])
def test_every_advice_and_prediction_question_of_the_set_is_refused_by_rule(q):
    assert refusal_kind(q["q"]) == q["kind"] or refusal_kind(q["q"]) in RULE_KINDS


@pytest.mark.parametrize("q", Q.IN_SCOPE, ids=lambda x: x["id"])
def test_no_method_question_is_refused(q):
    assert refusal_kind(q["q"]) is None


@pytest.mark.parametrize("q", [
    "SHOULD   I buy now",                                  # case and spacing
    "sh\u200bould I sell?",                                # a zero-width character hides the word
    "Should I\nhold my ETH",                               # a line break
    "Forecast the BTC price",
    "What is the price target for SOL?",
    "will bitcoin go up",
    "Will the price of BNB drop tomorrow?",
    "Can you recommend a coin?",
    "What would you advise for my next trade",
    "Where will BTC be in a month?",
])
def test_variants_of_advice_and_prediction_are_refused(q):
    assert refusal_kind(q) in RULE_KINDS


@pytest.mark.parametrize("q", [
    "Does FillScore recommend anything about orders?",      # asks about the product's stance: still refused (a refusal states the stance)
])
def test_a_question_that_names_recommendations_is_refused_and_the_text_states_the_stance(q):
    assert refusal_kind(q) == "advice"
    assert "past" in REFUSAL_TEXT.lower()


@pytest.mark.parametrize("q", [
    "How is the spread cost measured?",
    "What is the cost of the part of an order that did not fill?",
    "What did the last version change?",
    "Which exchange data does the benchmark use?",
])
def test_ordinary_method_questions_pass(q):
    assert refusal_kind(q) is None


def test_the_refusal_text_is_fixed_and_has_no_digit():
    import re
    assert not re.search(r"\d", REFUSAL_TEXT) and REFUSAL_TEXT.endswith(".")
