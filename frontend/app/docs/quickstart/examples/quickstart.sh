#!/usr/bin/env bash
# Reads the order summary of the account that owns the key. Needs FILLSCORE_API_URL (for example http://localhost:3001) and FILLSCORE_API_KEY.
set -euo pipefail
curl --silent --show-error --fail-with-body \
  --header "Authorization: Bearer ${FILLSCORE_API_KEY}" \
  "${FILLSCORE_API_URL}/api/audit/orders-summary"
