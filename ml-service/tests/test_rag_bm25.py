"""rag/bm25.py: tokenizer and BM25 ranking against hand-computed values (order 2026-12-17, B1/B2)."""
from __future__ import annotations

import math

from rag.bm25 import BM25Index, tokenize


def test_tokenize_lowercases_drops_stop_words_and_stems_plurals_only():
    assert tokenize("How is the Execution score computed?") == ["execution", "score", "computed"]
    assert tokenize("Fees and costs") == ["fee", "cost"]
    assert tokenize("class bps") == ["class", "bps"]                  # "ss" and short words keep their last letter


def test_tokenize_keeps_a_compound_and_adds_its_parts():
    assert tokenize("fill.eq_ratio") == ["fill.eq_ratio", "fill", "eq", "ratio"]
    # a version with and without its "v" is one token (found on the first retrieval run: "version 2.3.0" did not match "v2.3.0");
    # digit-only parts are not words
    assert tokenize("v2.3.0") == ["2.3.0"] and tokenize("version 2.3.0") == ["version", "2.3.0"]
    assert tokenize("scoring v2") == ["scoring", "2"] and tokenize("vol") == ["vol"]      # a word that starts with v is not a version


# Fixture: d0 = "cat sat mat" (3 terms), d1 = "dog sat" (2), d2 = "cat dog bird fish" (4). N = 3, avgdl = (3+2+4)/3 = 3, k1 = 1.5, b = 0.75.
# idf(t) = ln(1 + (N - n + 0.5) / (n + 0.5)).  "cat", "dog", "sat" each occur in 2 documents: idf = ln(1 + 1.5/2.5) = ln(1.6) = 0.4700036.
# Term score = idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * dl / avgdl)), tf = 1 everywhere, so the numerator is 2.5.
#   dl = 3: denominator 1 + 1.5 * (0.25 + 0.75 * 1)       = 2.5    -> 1.0
#   dl = 2: denominator 1 + 1.5 * (0.25 + 0.75 * 2/3)     = 2.125  -> 1.1764706
#   dl = 4: denominator 1 + 1.5 * (0.25 + 0.75 * 4/3)     = 2.875  -> 0.8695652
DOCS = [("d0", "cat sat mat"), ("d1", "dog sat"), ("d2", "cat dog bird fish")]
IDF = math.log(1.6)


def test_bm25_scores_match_the_hand_values():
    ix = BM25Index.build(DOCS)
    hits = dict(ix.search("cat", 10))
    assert set(hits) == {"d0", "d2"}                                   # d1 has no "cat"
    assert abs(hits["d0"] - IDF * 1.0) < 1e-9                          # 0.4700036
    assert abs(hits["d2"] - IDF * 0.8695652173913043) < 1e-9           # 0.4086988
    assert [h for h, _ in ix.search("cat", 10)] == ["d0", "d2"]


def test_a_two_term_query_adds_the_terms_and_orders_by_score():
    ix = BM25Index.build(DOCS)
    got = ix.search("sat dog", 10)
    # d1 holds both: 2 * 1.1764706 * idf = 1.1058; d0 holds "sat" only: 1.0 * idf = 0.4700; d2 holds "dog" only: 0.8695652 * idf = 0.4087
    assert [h for h, _ in got] == ["d1", "d0", "d2"]
    assert abs(got[0][1] - 2 * IDF * 1.1764705882352942) < 1e-9


def test_ties_are_broken_by_id_and_k_cuts_the_list():
    ix = BM25Index.build([("b", "same words"), ("a", "same words"), ("c", "other")])
    assert [h for h, _ in ix.search("same", 10)] == ["a", "b"]
    assert [h for h, _ in ix.search("same", 1)] == ["a"]


def test_an_unknown_term_and_an_empty_query_give_no_hit():
    ix = BM25Index.build(DOCS)
    assert ix.search("zebra", 5) == []
    assert ix.search("", 5) == []
    assert ix.search("the of", 5) == []                                # stop words only


def test_the_index_survives_a_round_trip_through_json_and_is_canonical():
    import json
    ix = BM25Index.build(DOCS)
    d = ix.to_dict()
    text = json.dumps(d, sort_keys=True, separators=(",", ":"))
    again = BM25Index.from_dict(json.loads(text))
    assert again.search("sat dog", 10) == ix.search("sat dog", 10)
    assert json.dumps(BM25Index.build(DOCS).to_dict(), sort_keys=True, separators=(",", ":")) == text   # the same input is the same bytes
