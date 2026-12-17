"""A small BM25 ranker with a deterministic tokenizer (F01 B1/B2). No library: the whole function is here and tested by hand values.

Score of a document D for a query Q: sum over the query terms t of idf(t) * tf * (k1 + 1) / (tf + k1 * (1 - b + b * |D| / avgdl)),
with idf(t) = ln(1 + (N - n_t + 0.5) / (n_t + 0.5)) (the Lucene form, never negative). Robertson and Zaragoza, "The Probabilistic Relevance
Framework: BM25 and Beyond" (2009), with k1 = 1.5 and b = 0.75 (the usual defaults).
"""
from __future__ import annotations

import math
import re
from collections import Counter

K1 = 1.5
B = 0.75
STOP = frozenset("the a an of to is are was were in on for and or how what which who when why do does did my me i it its this that with by at as be "
                 "can you your from about there their".split())
_TOKEN = re.compile(r"[a-z0-9]+(?:[._][a-z0-9]+)*")
_VERSION = re.compile(r"^v\d[\d.]*$")


def _stem(w: str) -> str:
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
        return w[:-1]
    return w


def tokenize(text: str) -> list[str]:
    out: list[str] = []
    for m in _TOKEN.finditer(text.lower()):
        tok = m.group(0)
        if _VERSION.match(tok):
            tok = tok[1:]                               # "v2.3.0" and "2.3.0" are one token
        if tok in STOP:
            continue
        out.append(_stem(tok))
        if "." in tok or "_" in tok:
            for part in re.split(r"[._]", tok):
                if len(part) >= 2 and not part.isdigit() and part not in STOP:
                    out.append(_stem(part))
    return out


class BM25Index:
    def __init__(self, ids: list[str], lengths: list[int], tfs: list[dict[str, int]], df: dict[str, int]):
        self.ids = ids
        self.lengths = lengths
        self.tfs = tfs
        self.df = df
        self.avgdl = (sum(lengths) / len(lengths)) if lengths else 0.0

    @classmethod
    def build(cls, docs: list[tuple[str, str]]) -> "BM25Index":
        ids, lengths, tfs = [], [], []
        df: Counter[str] = Counter()
        for did, text in docs:
            toks = tokenize(text)
            tf = Counter(toks)
            ids.append(did)
            lengths.append(len(toks))
            tfs.append(dict(tf))
            df.update(tf.keys())
        return cls(ids, lengths, tfs, dict(df))

    def idf(self, term: str) -> float:
        n = self.df.get(term, 0)
        return math.log(1 + (len(self.ids) - n + 0.5) / (n + 0.5))

    def search(self, query: str, k: int = 10) -> list[tuple[str, float]]:
        terms = list(dict.fromkeys(tokenize(query)))
        if not terms or not self.ids:
            return []
        scored: list[tuple[str, float]] = []
        for did, dl, tf in zip(self.ids, self.lengths, self.tfs):
            s = 0.0
            for t in terms:
                f = tf.get(t)
                if f:
                    s += self.idf(t) * f * (K1 + 1) / (f + K1 * (1 - B + B * dl / self.avgdl))
            if s > 0:
                scored.append((did, s))
        scored.sort(key=lambda x: (-x[1], x[0]))
        return scored[:k]

    def to_dict(self) -> dict:
        """The index as plain JSON data. Keys are sorted by the caller; counts are integers, so the bytes depend on the input only."""
        return {"k1": K1, "b": B, "ids": self.ids, "lengths": self.lengths,
                "tf": [dict(sorted(t.items())) for t in self.tfs], "df": dict(sorted(self.df.items()))}

    @classmethod
    def from_dict(cls, d: dict) -> "BM25Index":
        return cls(list(d["ids"]), list(d["lengths"]), [dict(t) for t in d["tf"]], dict(d["df"]))
