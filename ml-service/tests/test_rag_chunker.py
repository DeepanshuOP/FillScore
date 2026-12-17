"""rag/chunker.py (order 2026-12-17, B1): stable chunk ids, source paths, sentence ids.

Every expected value below is written by hand from the fixture text: nothing is read back from the code.
"""
from __future__ import annotations

from rag.chunker import Chunk, chunk_markdown, normalize_for_match, split_sentences

DOC = """# Score guide

Intro sentence one. Intro sentence two.

## Alpha
- Item one has text.
- Item two has text.

```text
code is never a sentence.
```

| a | b |
|---|---|
| table | rows are skipped |

## Beta
Beta body, version 2.3.0 keeps its dots. See **bold** and `code` and [a link](https://example.invalid/x) too.
"""


def test_headings_make_chunks_with_stable_ids_and_the_source_path():
    chunks = chunk_markdown(DOC, path="docs/guide.md", slug="guide")
    # the document's top heading names the document: it is the id of the text under it, and is left out of the sections' paths
    assert [c.id for c in chunks] == ["guide:score-guide", "guide:alpha", "guide:beta"]
    assert {c.path for c in chunks} == {"docs/guide.md"}
    assert [c.title for c in chunks] == ["Score guide", "Alpha", "Beta"]


def test_sentences_are_split_by_hand_values_and_get_positional_ids():
    chunks = chunk_markdown(DOC, path="docs/guide.md", slug="guide")
    assert chunks[0].sentences == ("Intro sentence one.", "Intro sentence two.")
    assert chunks[1].sentences == ("Item one has text.", "Item two has text.")       # list items are sentences; code and table rows are not
    assert chunks[2].sentences == ("Beta body, version 2.3.0 keeps its dots.", "See bold and code and a link too.")
    assert [c.sentence_id(i) for c in chunks[:1] for i in range(2)] == ["s0", "s1"]


def test_an_id_does_not_change_when_other_text_changes():
    base = {c.id: c for c in chunk_markdown(DOC, path="docs/guide.md", slug="guide")}
    edited = DOC.replace("Item one has text.", "Item one was rewritten.").replace("Intro sentence one.", "Intro sentence one. Added.")
    new = {c.id: c for c in chunk_markdown(edited, path="docs/guide.md", slug="guide")}
    assert list(base) == list(new)                                                   # same ids, same order
    assert new["guide:alpha"].sentences[0] == "Item one was rewritten."   # content moved, id did not


def test_a_repeated_heading_gets_a_numbered_id_and_a_long_chunk_is_split_in_parts():
    text = "# T\n## Same\nOne here.\n## Same\nTwo here.\n## Long\n" + " ".join(f"Sentence number {i}." for i in range(10)) + "\n"
    chunks = chunk_markdown(text, path="x.md", slug="x", max_sentences=4)
    ids = [c.id for c in chunks]
    assert ids == ["x:same", "x:same-2", "x:long", "x:long~2", "x:long~3"]
    assert [len(c.sentences) for c in chunks[2:]] == [4, 4, 2]                       # 10 sentences, parts of at most 4


def test_a_chunk_with_no_sentence_is_dropped():
    chunks = chunk_markdown("# Only\n\n```\ncode\n```\n\n## Next\nReal text.\n", path="x.md", slug="x")
    assert [c.id for c in chunks] == ["x:next"]


def test_split_sentences_keeps_decimals_versions_and_abbreviations_whole():
    s = "Version 2.3.0 costs 0.5 bps, e.g. on BTCUSDT. The next one starts here! Is it a question? Yes."
    assert split_sentences(s) == ["Version 2.3.0 costs 0.5 bps, e.g. on BTCUSDT.", "The next one starts here!", "Is it a question?", "Yes."]


def test_normalize_for_match_removes_markup_and_space_differences_only():
    assert normalize_for_match("See **bold**  and `code`\nnow.") == normalize_for_match("See bold and code now.")
    assert normalize_for_match("a") != normalize_for_match("b")


def test_text_fences_are_read_only_when_asked():
    # docs/methodology/measurement-v1.0.0.md keeps its prose inside ```text fences; a ```python fence stays code either way.
    doc = "# M\n\n```text\nBenchmarks come from prints. Prints are public.\n```\n\n```python\nx = 1.\n```\n"
    assert chunk_markdown(doc, path="m.md", slug="m") == []
    got = chunk_markdown(doc, path="m.md", slug="m", text_fences=True)
    assert [c.sentences for c in got] == [("Benchmarks come from prints.", "Prints are public.")]


def test_a_list_item_that_wraps_onto_the_next_line_is_one_sentence():
    doc = "# D\n## S\n- First item that wraps\n  onto a second line.\n- Second item.\n"
    assert [c.sentences for c in chunk_markdown(doc, path="d.md", slug="d")] == [("First item that wraps onto a second line.", "Second item.")]


def test_a_chunk_is_immutable_and_knows_its_sentence_ids():
    c = Chunk(id="a:b", source="a", path="p.md", title="B", sentences=("One.", "Two."))
    assert c.sentence_ids() == ["s0", "s1"]
    try:
        c.id = "x"  # type: ignore[misc]
        raise AssertionError("a chunk must be frozen")
    except AttributeError:
        pass
