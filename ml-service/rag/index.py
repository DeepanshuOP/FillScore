"""The committed public index (F01 B1): chunks, their sentences, source hashes and the BM25 statistics, as one canonical JSON file.

`python -m rag.build_index` writes `rag/public_index.json`; `--check` rebuilds it in memory and fails when the committed bytes differ,
so a changed document, chunker or filter cannot leave a stale index in the repository. Nothing in it is private.
"""
from __future__ import annotations

import json
from pathlib import Path

from rag.bm25 import BM25Index
from rag.chunker import Chunk
from rag.corpus import SOURCES, build_chunks

INDEX_FORMAT = "rag-index-1"
INDEX_PATH = Path(__file__).resolve().parent / "public_index.json"


def doc_text(c: Chunk) -> str:
    """What BM25 reads for a chunk: its title twice (a heading is a strong cue) and its sentences."""
    return f"{c.title} {c.title} " + " ".join(c.sentences)


def build_document() -> dict:
    chunks, meta = build_chunks()
    bm25 = BM25Index.build([(c.id, doc_text(c)) for c in chunks])
    return {
        "version": INDEX_FORMAT,
        "meta": {**meta, "slugs": sorted({s.slug for s in SOURCES})},
        "chunks": [{"id": c.id, "source": c.source, "path": c.path, "title": c.title, "sentences": list(c.sentences)} for c in chunks],
        "bm25": bm25.to_dict(),
    }


def build_bytes() -> bytes:
    return (json.dumps(build_document(), sort_keys=True, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


class PublicIndex:
    def __init__(self, doc: dict):
        self.meta = doc["meta"]
        self._chunks = {c["id"]: Chunk(c["id"], c["source"], c["path"], c["title"], tuple(c["sentences"])) for c in doc["chunks"]}
        self.bm25 = BM25Index.from_dict(doc["bm25"])

    def chunk(self, chunk_id: str) -> Chunk | None:
        return self._chunks.get(chunk_id)

    def chunks(self) -> list[Chunk]:
        return list(self._chunks.values())

    def search(self, query: str, k: int = 10) -> list[tuple[str, float]]:
        return self.bm25.search(query, k)


_cached: PublicIndex | None = None


def load_public_index(path: Path = INDEX_PATH, fresh: bool = False) -> PublicIndex:
    global _cached
    if path == INDEX_PATH and _cached is not None and not fresh:
        return _cached
    ix = PublicIndex(json.loads(path.read_bytes()))
    if path == INDEX_PATH:
        _cached = ix
    return ix
