#!/usr/bin/env bash
# Runs bench.mjs one route at a time against a FRESH backend process each time (a route that exhausts the heap must not poison the next one).
#   bash perf/run-bench.sh <label> [seconds=20]
# Needs: a local mongod holding the lab account on 127.0.0.1:27019 (perf/seedPerf.ts), `npm run build` done, autocannon in ../.work/perf-tools.
# The backend gets dummy local secrets (nothing here is a credential) and no .env values override them (dotenv never overrides set variables).
set -u
cd "$(dirname "$0")/.."
LABEL="${1:-run}"; SECONDS_PER="${2:-20}"
# throwaway secrets made fresh for this run (nothing secret is stored in this file)
SECRET="$(openssl rand -hex 24)"; REFRESH_SECRET="$(openssl rand -hex 24)"; ENC_KEY="$(openssl rand -hex 32)"
ROUTES=("orders-summary (whole" "orders-summary (month window" "orders-summary (month + compare" "orders-ledger (whole" "fills page 1" "fills page 50" "cost-by-day" "score")
# BENCH_EXTRA=1 adds the routes of the B3 changes (a paged ledger, a cursor page); the old server ignored their parameters
if [ "${BENCH_EXTRA:-0}" = "1" ]; then ROUTES+=("orders-ledger (limit 50)" "fills (cursor page"); fi
mkdir -p ../.work/perf
: > "../.work/perf/$LABEL.md"
for R in "${ROUTES[@]}"; do
  NODE_ENV=production PORT=3001 MONGODB_URI=mongodb://127.0.0.1:27019/fillscore_perf JWT_ACCESS_SECRET="$SECRET" \
    JWT_REFRESH_SECRET="$REFRESH_SECRET" ENCRYPTION_KEY="$ENC_KEY" \
    GOOGLE_CLIENT_ID=x GOOGLE_CLIENT_SECRET=x GITHUB_CLIENT_ID=x GITHUB_CLIENT_SECRET=x FRONTEND_URL=http://localhost:3000 \
    BACKEND_URL=http://localhost:3001 ALLOWED_ORIGINS=http://localhost:3000 GLOBAL_LIMIT_MAX=999999 AUDIT_READ_LIMIT_MAX=999999 RESYNC_ENABLED=false \
    node dist/index.js > "/tmp/perf-backend-$LABEL.log" 2>&1 &
  PID=$!
  for _ in $(seq 1 30); do curl -sf http://127.0.0.1:3001/health > /dev/null && break; sleep 1; done
  PERF_JWT_SECRET="$SECRET" node perf/bench.mjs "$LABEL-part" --seconds "$SECONDS_PER" --routes "$R" 2>> "../.work/perf/$LABEL.log" | grep '^| ' | grep -v -e '^| Route' -e '^|---' >> "../.work/perf/$LABEL.md"
  kill "$PID" 2> /dev/null; wait "$PID" 2> /dev/null
  sleep 1
done
echo "| Route | Connections | req/s | p50 ms | p95 ms | p99 ms | non-2xx | errors | timeouts |"
echo "|---|---:|---:|---:|---:|---:|---:|---:|---:|"
cat "../.work/perf/$LABEL.md"
