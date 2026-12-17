"""Per-user trade notes: indexed and searched inside the ml-service only (F01 B1).

Notes are never sent to a model (SECURITY.md). They are matched by BM25 at query time and returned as ranked search results ("Your notes
that match"); no model step reads them. The index is built from a read-only query that names the account id from the verified token, and
`build_note_index` drops any row of another account again, so one faulty query cannot put B's note into A's results. Nothing is stored.
"""
from __future__ import annotations

from rag.bm25 import BM25Index

MAX_NOTES = 2000
MAX_NOTE_CHARS = 500           # the stored limit (backend Trade.note maxlength)


async def fetch_notes(account_id: str, db) -> list[dict]:
    """The account's trades that carry a note. Read only. `db` is a Mongo database handle; the filter always names the account."""
    cursor = db["trades"].find({"accountId": account_id, "note": {"$type": "string", "$ne": ""}},
                               {"_id": 0, "accountId": 1, "tradeId": 1, "symbol": 1, "executedAt": 1, "note": 1})
    return [d async for d in cursor.limit(MAX_NOTES)]


class NoteIndex:
    def __init__(self, account_id: str, rows: list[dict]):
        self.account_id = account_id
        self._rows = {r["tradeId"]: r for r in rows}
        self._bm25 = BM25Index.build([(tid, r["note"]) for tid, r in self._rows.items()])

    @property
    def size(self) -> int:
        return len(self._rows)

    def search(self, account_id: str, query: str, k: int = 5) -> list[dict]:
        if account_id != self.account_id:
            raise PermissionError("this note index belongs to another account")
        out = []
        for tid, score in self._bm25.search(query, k):
            r = self._rows[tid]
            ex = r.get("executedAt")
            out.append({"tradeId": tid, "symbol": r.get("symbol"), "executedAt": ex.isoformat() if hasattr(ex, "isoformat") else ex,
                        "note": r["note"], "score": score})
        return out


def build_note_index(account_id: str, rows: list[dict]) -> NoteIndex:
    mine = [{**r, "note": str(r["note"])[:MAX_NOTE_CHARS]} for r in rows
            if r.get("accountId") == account_id and isinstance(r.get("note"), str) and r["note"].strip() and r.get("tradeId")]
    return NoteIndex(account_id, mine)
