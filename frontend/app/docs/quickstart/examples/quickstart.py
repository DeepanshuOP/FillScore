# Reads the order summary of the account that owns the key. Standard library only. Run: python quickstart.py
# Needs FILLSCORE_API_URL (for example http://localhost:3001) and FILLSCORE_API_KEY.
import json
import os
import sys
import urllib.error
import urllib.request

request = urllib.request.Request(
    f"{os.environ['FILLSCORE_API_URL']}/api/audit/orders-summary",
    headers={"Authorization": f"Bearer {os.environ['FILLSCORE_API_KEY']}"},
)
try:
    with urllib.request.urlopen(request) as response:
        print(f"rate limit left: {response.headers['X-RateLimit-Remaining']} of {response.headers['X-RateLimit-Limit']}", file=sys.stderr)
        print(json.dumps(json.load(response)))
except urllib.error.HTTPError as error:
    sys.exit(f"HTTP {error.code}: {error.read().decode()}")
