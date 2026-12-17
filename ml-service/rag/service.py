"""The service around "Ask the method" (F01 B3): who may ask, the budget, and where the account's own data is read from.

A demo account (or an anonymous visitor on a public page, who sends a demo id) asks the public corpus only. A signed-in account also gets its
own notes searched and sentences about its costliest orders, both read from Mongo (read only) with the account id of the verified token.
One question costs RAG_UNITS (1) of the same allowance as the audits, taken when the selector is first called; a question that is refused by
rule, finds nothing, or is answered without a model costs nothing. If the allowance or the router is not available the answer is the
code-built best match and says `degraded`.
"""
from __future__ import annotations

import os

from agents.errors import DAILY_BUDGET_EXHAUSTED, MODEL_UNAVAILABLE, RATE_LIMIT_EXHAUSTED, CouncilError
from config.demo_users import VALID_DEMO_USERS
from rag.answer import rag_answer
from rag.notes import fetch_notes

RAG_UNITS = 1


class BudgetedLLM:
    """Takes the budget the first time the model is actually called, and refuses (a typed error) when it is not available."""

    def __init__(self, router_factory, account_id: str):
        self._factory, self._account, self._charged, self._router = router_factory, account_id, False, None

    async def complete(self, *args, **kwargs):
        from config.budget import council_budget

        if self._router is None:
            self._router = self._factory()
        problem = await self._router.capacity_problem()
        if problem == "no_provider":
            raise CouncilError(MODEL_UNAVAILABLE)
        if problem is not None:
            raise CouncilError(DAILY_BUDGET_EXHAUSTED)
        if not self._charged:
            decision = council_budget.try_acquire(self._account, RAG_UNITS)
            if not decision.allowed:
                raise CouncilError(RATE_LIMIT_EXHAUSTED if decision.reason == "account" else DAILY_BUDGET_EXHAUSTED, retry_after_s=decision.retry_after_s)
            self._charged = True
        return await self._router.complete(*args, **kwargs)


def _router():
    from agents import llm_router

    return llm_router.get_default_router()


async def _load_notes(account_id: str) -> list[dict]:
    from agents.metrics.loader import _get_mongo_client

    client = _get_mongo_client()
    try:
        return await fetch_notes(account_id, client[os.getenv("MONGO_DB_NAME", "fillscore")])
    finally:
        client.close()


async def ask_rag(account_id: str, question: str, llm=None) -> dict:
    from agents.ask_service import load_account_data

    is_demo = account_id in VALID_DEMO_USERS
    model = llm or BudgetedLLM(_router, account_id)
    out = await rag_answer(question, account_id=account_id, is_demo=is_demo, llm=model,
                           load_notes=None if is_demo else _load_notes,
                           load_measurements=None if is_demo else load_account_data)
    return out
