"""Rule-based refusal for "Ask the method" (F01 B3): a question that asks for advice or a prediction is refused here, before any model call.

FillScore grades past execution. It never predicts, signals or advises (CLAUDE.md rule 1). The rules are regular expressions over the
cleaned question (invisible characters removed, spacing folded, lower case). A question no rule matches goes on to retrieval; a model that
is then asked still cannot write an answer: it only selects sentences. Rules are versioned with RAG_RULES_VERSION.
"""
from __future__ import annotations

import re

from agents.ask import _INVISIBLE, clean_question

REFUSAL_TEXT = ("FillScore grades how past orders were executed. It does not give advice, trading signals or price predictions, "
                "so it does not answer this question. Ask how a measurement, a score or a version of the method works.")

_ADVICE = [
    r"\bshould\s+(i|we|my|you)\b",
    r"\bwhat\s+should\b",
    r"\bwhich\b[^?.]*\bshould\b",
    r"\b(recommend|advise|advice|suggest)\w*\b",
    r"\b(trading\s+)?signals?\b",
    r"\bbest\s+(exchange|coin|token|pair|order\s+type|time)\b[^?.]*\b(for\s+me|to\s+(buy|sell|trade|use|route)|i\s+(use|trade))\b",
    r"\b(good|right|best|wrong|bad)\s+time\s+to\s+(buy|sell|trade|enter|exit|hold)\b",
    r"\bhow\s+much\s+(will|would|could|can)\s+i\s+(save|make|earn|gain|lose)\b",
    r"\bwhat\s+(will|would)\s+i\s+(save|gain|earn)\b",
    r"\b(should|can|could)\s+you\s+(tell|help)\s+me\s+(buy|sell|trade)\b",
]
_PREDICTION = [
    r"\b(predict|forecast|projection|price\s+target)\w*\b",
    r"\bwill\b[^?.]*\b(go\s+up|go\s+down|rise|fall|drop|increase|decrease|reach|pump|dump|crash|moon)\b",
    r"\bwhere\s+will\b[^?.]*\b(be|go|trade)\b",
    r"\bwhat\s+will\b[^?.]*\b(price|cost|spread)\b",
    r"\b(next|coming)\s+(hour|day|week|month|year)\b[^?.]*\b(price|go\s+up|rise|fall|move)\b",
]
_ADVICE_RX = [re.compile(p) for p in _ADVICE]
_PREDICTION_RX = [re.compile(p) for p in _PREDICTION]


def _fold(q: str) -> str:
    q = _INVISIBLE.sub("", q)
    return re.sub(r"\s+", " ", q).strip().lower()


def refusal_kind(question: str) -> str | None:
    """"advice", "prediction" or None. A prediction rule is tried after the advice rules."""
    q = _fold(clean_question(question))
    if any(rx.search(q) for rx in _ADVICE_RX):
        return "advice"
    if any(rx.search(q) for rx in _PREDICTION_RX):
        return "prediction"
    return None
