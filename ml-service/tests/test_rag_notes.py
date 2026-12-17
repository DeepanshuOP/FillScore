"""rag/notes.py: the per-user note index is built at query time, read only, and scoped by the account id (order 2026-12-17, B1).

Two accounts, A and B, hold notes on the same subject. B's note must never appear in A's hits, ranking or error text.
"""
from __future__ import annotations

import asyncio
import json

import pytest

from rag.notes import build_note_index, fetch_notes

NOTES = [
    {"accountId": "A", "tradeId": "a1", "symbol": "BNBUSDT", "executedAt": "2024-01-02T10:00:00Z", "note": "chasing the BNB breakout, got a poor fill"},
    {"accountId": "A", "tradeId": "a2", "symbol": "BNBUSDT", "executedAt": "2024-01-03T10:00:00Z", "note": "rule: skip BNB after breakout"},
    {"accountId": "A", "tradeId": "a3", "symbol": "ETHUSDT", "executedAt": "2024-01-04T10:00:00Z", "note": ""},          # an empty note is not indexed
    {"accountId": "B", "tradeId": "b1", "symbol": "BNBUSDT", "executedAt": "2024-01-02T11:00:00Z", "note": "secret plan about the BNB breakout rule"},
]


class Cursor:
    def __init__(self, rows):
        self.rows = rows

    def limit(self, n):
        return Cursor(self.rows[:n])

    def __aiter__(self):
        async def gen():
            for r in self.rows:
                yield r
        return gen()


class Coll:
    """A collection that applies the accountId and note filter as Mongo would (`leaky` = a faulty one that ignores the filter)."""

    def __init__(self, rows, leaky=False):
        self.rows, self.leaky, self.seen_filter = rows, leaky, None

    def find(self, flt, projection=None):
        self.seen_filter = flt
        rows = self.rows if self.leaky else [r for r in self.rows if r["accountId"] == flt["accountId"]]
        return Cursor([{k: v for k, v in r.items() if k != "accountId"} | {"accountId": r["accountId"]} for r in rows if r.get("note")])


class Db(dict):
    def __getitem__(self, name):
        return super().__getitem__(name)


def db(leaky=False):
    return Db(trades=Coll(NOTES, leaky))


def run(coro):
    return asyncio.run(coro)


def test_the_query_is_scoped_by_the_account_id_and_reads_only_notes():
    d = db()
    rows = run(fetch_notes("A", d))
    assert d["trades"].seen_filter["accountId"] == "A" and "note" in d["trades"].seen_filter     # the filter names the account and the note field
    assert sorted(r["tradeId"] for r in rows) == ["a1", "a2"]


# Hand values. Index of A's two notes (tokens, stop words and "the" removed, plurals stemmed):
#   a1 "chasing the BNB breakout, got a poor fill" -> chasing bnb breakout got poor fill (6), a2 "rule: skip BNB after breakout" -> rule skip bnb after breakout (5)
#   N = 2, avgdl = 5.5, df(breakout) = 2: idf = ln(1 + (2 - 2 + 0.5) / (2 + 0.5)) = ln(1.2) = 0.18232
#   a1: 0.18232 * 2.5 / (1 + 1.5 * (0.25 + 0.75 * 6 / 5.5)) = 0.18232 * 0.96070 = 0.17515
#   a2: 0.18232 * 2.5 / (1 + 1.5 * (0.25 + 0.75 * 5 / 5.5)) = 0.18232 * 1.04265 = 0.19010   -> the shorter note ranks first
def test_hits_are_ranked_by_hand_values_and_hold_the_users_own_note():
    ix = build_note_index("A", run(fetch_notes("A", db())))
    hits = ix.search("A", "breakout", 5)
    assert [h["tradeId"] for h in hits] == ["a2", "a1"]
    assert abs(hits[0]["score"] - 0.19010) < 5e-5 and abs(hits[1]["score"] - 0.17515) < 5e-5
    assert hits[0]["note"] == "rule: skip BNB after breakout" and hits[0]["symbol"] == "BNBUSDT"


def test_b_note_never_reaches_a_even_when_the_store_is_faulty():
    # The collection ignores the account filter and returns B's row too: the index drops it, a second layer behind the query filter.
    rows = run(fetch_notes("A", db(leaky=True)))
    ix = build_note_index("A", rows)
    for q in ("breakout", "secret plan", "BNB rule", "plan"):
        out = json.dumps(ix.search("A", q, 10))
        assert "b1" not in out and "secret plan" not in out, q
    assert ix.size == 2


def test_an_index_refuses_a_search_for_another_account_and_says_nothing_of_the_notes():
    ix = build_note_index("A", run(fetch_notes("A", db())))
    with pytest.raises(PermissionError) as e:
        ix.search("B", "breakout", 5)
    assert "breakout" not in str(e.value) and "a1" not in str(e.value)


def test_b_sees_only_b_and_an_account_with_no_note_gets_an_empty_list():
    assert [h["tradeId"] for h in build_note_index("B", run(fetch_notes("B", db()))).search("B", "breakout", 5)] == ["b1"]
    assert build_note_index("C", run(fetch_notes("C", db()))).search("C", "breakout", 5) == []


def test_a_note_is_cut_to_500_characters_and_an_empty_query_has_no_hit():
    long = {"accountId": "A", "tradeId": "z", "symbol": "X", "executedAt": "t", "note": "breakout " + "x" * 600}
    ix = build_note_index("A", [long])
    assert len(ix.search("A", "breakout", 1)[0]["note"]) == 500
    assert ix.search("A", "", 5) == []
