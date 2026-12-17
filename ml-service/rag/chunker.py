"""Chunker for the RAG corpus (F01, order 2026-12-17 B1).

A document becomes chunks. A chunk is a heading's body: its id is `<slug>:<heading path>` (so an id survives edits of its own text and of
other chunks), its sentences are the unit an answer is made of, and each sentence has a positional id `s0`, `s1`, ... inside its chunk.
Nothing here is a model: the same text always gives the same chunks.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

MAX_SENTENCES = 8                      # a longer heading body is split in parts `~2`, `~3` (the first part has no suffix)
_ABBREV = ("e.g.", "i.e.", "vs.", "etc.", "approx.", "no.", "fig.")


@dataclass(frozen=True)
class Chunk:
    id: str
    source: str                        # the source slug, e.g. "methodology"
    path: str                          # the repository path of the file the chunk was read from
    title: str
    sentences: tuple[str, ...]

    def sentence_ids(self) -> list[str]:
        return [f"s{i}" for i in range(len(self.sentences))]

    def sentence_id(self, i: int) -> str:
        return f"s{i}"


_LINK = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
_EMPH = re.compile(r"(\*\*|__|\*|`)")
_SPACE = re.compile(r"\s+")
_BOUNDARY = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(\[])")


def strip_markup(text: str) -> str:
    """Inline markdown to plain text: a link keeps its words, emphasis and code marks go."""
    return _SPACE.sub(" ", _EMPH.sub("", _LINK.sub(r"\1", text))).strip()


def normalize_for_match(text: str) -> str:
    """The form in which a sentence is compared with its source: markup, case-insensitive spacing and nothing else removed."""
    return strip_markup(text)


def split_sentences(text: str) -> list[str]:
    """Split on . ! ? followed by space and a capital or digit; a decimal, a version number and a listed abbreviation do not split."""
    text = _SPACE.sub(" ", text).strip()
    if not text:
        return []
    out: list[str] = []
    start = 0
    for m in _BOUNDARY.finditer(text):
        piece = text[start:m.start()]
        if piece.lower().endswith(_ABBREV):
            continue
        out.append(piece.strip())
        start = m.end()
    out.append(text[start:].strip())
    return [s for s in out if s]


def _slug(heading: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", strip_markup(heading).lower()).strip("-")
    return s or "section"


_HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
_LIST = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+(.*)$")


def chunk_markdown(text: str, path: str, slug: str, max_sentences: int = MAX_SENTENCES, text_fences: bool = False) -> list[Chunk]:
    """Chunks of a markdown document, in document order. Code fences, tables, HTML comments and rules are not sentences; with
    `text_fences` the lines of a fence marked ```text are read as prose (a document that keeps its prose there), other fences stay code."""
    sections: list[tuple[list[tuple[int, str]], list[str]]] = []      # (heading stack, body lines)
    stack: list[tuple[int, str]] = []
    body: list[str] = []
    in_fence = False
    fence_is_prose = False
    in_comment = False
    started = False

    def flush() -> None:
        if started:
            sections.append((list(stack), body[:]))

    for raw in text.splitlines():
        line = raw.rstrip()
        if line.lstrip().startswith("```"):
            if not in_fence:
                fence_is_prose = text_fences and line.lstrip()[3:].strip().lower() == "text"
                if fence_is_prose:
                    body.append("")
            else:
                fence_is_prose = False
                body.append("")
            in_fence = not in_fence
            continue
        if in_fence and not fence_is_prose:
            continue
        if "<!--" in line:
            in_comment = "-->" not in line
            continue
        if in_comment:
            in_comment = "-->" not in line
            continue
        m = _HEADING.match(line)
        if m:
            flush()
            level = len(m.group(1))
            while stack and stack[-1][0] >= level:
                stack.pop()
            stack.append((level, m.group(2)))
            body = []
            started = True
            continue
        if not line.strip() or line.lstrip().startswith("|") or re.fullmatch(r"\s*([-*_]\s*){3,}", line):
            body.append("")                                           # a blank line ends a paragraph; a table row or rule is dropped
            continue
        body.append(line)
    flush()

    chunks: list[Chunk] = []
    used: dict[str, int] = {}
    for heading_stack, lines in sections:
        sentences: list[str] = []
        para: list[str] = []

        def end_para() -> None:
            if para:
                sentences.extend(split_sentences(strip_markup(" ".join(para))))
                para.clear()

        for ln in lines:
            if not ln.strip():
                end_para()
                continue
            item = _LIST.match(ln)
            if item:                                   # a list item starts a new buffer; its continuation lines (markdown's lazy
                end_para()                             # continuation) and a paragraph's lines join the buffer they follow
                para.append(item.group(1).strip())
            else:
                para.append(ln.strip())
        end_para()
        if not sentences:
            continue
        path_headings = heading_stack[1:] if len(heading_stack) > 1 else heading_stack     # the top heading names the document
        base = f"{slug}:" + "/".join(_slug(h) for _l, h in path_headings)
        n = used.get(base, 0) + 1
        used[base] = n
        cid = base if n == 1 else f"{base}-{n}"
        title = strip_markup(heading_stack[-1][1]) if heading_stack else slug
        for part, i in enumerate(range(0, len(sentences), max_sentences), start=1):
            chunks.append(Chunk(id=cid if part == 1 else f"{cid}~{part}", source=slug, path=path, title=title,
                                sentences=tuple(sentences[i:i + max_sentences])))
    return chunks
