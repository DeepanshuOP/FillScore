#!/usr/bin/env bash
# Release check for the two packages that could be published. It publishes NOTHING: it builds, installs into scratch directories and tests.
#   bash scripts/release_check.sh
# 1. fillscore-metrics (packages/fillscore-metrics): build a wheel and an sdist with `uv build`, install each into a clean venv, run its tests.
# 2. mcp-server: `npm pack`, install the tarball into a clean directory, start the installed server over stdio, send `initialize` and `tools/list`.
# Needs: uv, node 26 (nvm), network access to read PyPI and the npm registry (downloads only). Scratch space: .work/release-check (local-only, gitignored).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
S="$ROOT/.work/release-check"
rm -rf "$S"; mkdir -p "$S/dist" "$S/mcp"
export PATH="$HOME/.nvm/versions/node/v26.13.1/bin:$HOME/.local/bin:$PATH"

echo "== fillscore-metrics: build =="
# built from a copy, so the build leaves no build/ or egg-info directory in the repository
cp -r "$ROOT/packages/fillscore-metrics" "$S/src-metrics"
find "$S/src-metrics" -name __pycache__ -type d -prune -exec rm -rf {} +
(cd "$S/src-metrics" && uv build --out-dir "$S/dist" . ) 2>&1 | tail -3
WHEEL="$(ls "$S"/dist/*.whl)"; SDIST="$(ls "$S"/dist/*.tar.gz)"
echo "wheel: $(basename "$WHEEL")"; echo "sdist: $(basename "$SDIST")"

for KIND in wheel sdist; do
  echo "== fillscore-metrics: install the $KIND in a clean venv and run its tests =="
  V="$S/venv-$KIND"
  uv venv --quiet "$V"
  ART="$WHEEL"; [ "$KIND" = sdist ] && ART="$SDIST"
  uv pip install --quiet --python "$V/bin/python" "$ART" pytest
  # the tests run from a directory that does not hold the source package, so the installed one is what is imported
  mkdir -p "$S/tests-$KIND"; cp -r "$ROOT/packages/fillscore-metrics/tests" "$S/tests-$KIND/"
  (cd "$S/tests-$KIND" && "$V/bin/python" -c "import fillscore_metrics, sys; print('imported from', fillscore_metrics.__file__)" && "$V/bin/python" -m pytest -q tests 2>&1 | tail -3)
done

echo "== mcp-server: npm pack, install the tarball, run it =="
(cd "$ROOT/mcp-server" && npm pack --silent --pack-destination "$S" ) > "$S/pack.txt"
TGZ="$S/$(tail -1 "$S/pack.txt")"
echo "tarball: $(basename "$TGZ") ($(du -k "$TGZ" | cut -f1) kB); files:"; tar -tzf "$TGZ" | sed 's/^/  /'
(cd "$S/mcp" && npm init -y > /dev/null && npm install --silent --no-audit --no-fund "$TGZ")
node "$ROOT/scripts/mcp_initialize_probe.mjs" "$S/mcp/node_modules/fillscore-mcp/server.mjs" 6
echo "== release check passed (nothing was published) =="
