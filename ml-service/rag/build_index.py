"""`python -m rag.build_index` writes the public index; `--check` fails (exit 1) when the committed file is not what a fresh build gives."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from rag.index import INDEX_PATH, build_bytes


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="compare the committed index with a fresh build, write nothing")
    ap.add_argument("--path", default=str(INDEX_PATH))
    args = ap.parse_args(argv)
    path = Path(args.path)
    fresh = build_bytes()
    if args.check:
        have = path.read_bytes() if path.exists() else b""
        if have != fresh:
            print(f"the public index {path} is stale: run `python -m rag.build_index` and commit it")
            return 1
        print(f"the public index is current ({len(fresh)} bytes)")
        return 0
    path.write_bytes(fresh)
    print(f"wrote {path} ({len(fresh)} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
