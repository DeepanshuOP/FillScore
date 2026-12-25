# Connect the read-only FillScore MCP server to Claude Code

The server is the npm package [fillscore-mcp](https://www.npmjs.com/package/fillscore-mcp). `npx` downloads and starts it, so there is
nothing to clone or install first. The commands below are for you to run; nothing here edits a settings file for you.

The server reads only. Every tool makes one `GET` to the FillScore API; it computes, predicts and advises nothing.

## 1. Add it on a demo account (no key)

```bash
claude mcp add --transport stdio fillscore \
  --env FILLSCORE_API_URL=https://fill-score-kappa.vercel.app \
  --env FILLSCORE_DEMO_USER=demo-moderate \
  -- npx -y fillscore-mcp
```

Check it: `claude mcp list` should show `fillscore` as connected. Inside Claude Code, `/mcp` shows its tools.

To remove it later: `claude mcp remove fillscore`.

## 2. The demo-account call to try

Ask Claude Code: "Call `fillscore_score` and `fillscore_orders_summary` for the demo account and quote the tool output."
What the published 0.2.0 answered for `demo-moderate` on 2026-12-25 (the tool output is the authority):

- `fillscore_score`: the measured score under scoring v2.3.0, composite 93.40556873724222 (A), with the version and integrity hash.
  The demo is a synthetic trader on real January 2024 prices, and the tool says so.
- `fillscore_orders_summary`: how the 245 orders ended and the shortfall totals per term, in USD and basis points.

The other tools: `fillscore_exceptions`, `fillscore_order_replay` (needs an `orderId`), `fillscore_rankings` (`by` is `symbol` or
`hour`), `fillscore_venue_comparison`, `fillscore_coverage` (what the stored fills cover and what was not measured; a key needs the
`read:score` scope). Numbers Claude writes in its own words are Claude's, not FillScore's: quote the tool output.

The address is the site itself, which passes `/api` on to the API. The site stores the demo accounts' answers, so these calls do not wait for
the free API server, which sleeps when nobody uses it. With your own account the first call can take a minute or more, or fail: make it again.

## 3. Your own account (after you have scored real trades)

Create a key in FillScore under Settings (`/app/settings`), "API keys for AI clients (read-only)". It is shown once. Then:

```bash
claude mcp add --transport stdio fillscore-me \
  --env FILLSCORE_API_URL=https://fill-score-kappa.vercel.app \
  --env FILLSCORE_API_KEY=<the key, pasted by you> \
  -- npx -y fillscore-mcp
```

The key can only read (`GET` and `HEAD`), only the data of the scopes ticked when it was made, and only its owner's account. It expires after
90 days unless you choose another time, is limited to 60 requests a minute, and can be revoked in Settings.
Do not paste a key into a file in a repository. `claude mcp add` stores it in Claude Code's own configuration.

## What it needs

| Item | Value |
|---|---|
| Command | `npx -y fillscore-mcp` |
| Transport | stdio |
| Node | 22 or later. All seven tools of 0.2.0 answered on 22.23.2 and 26.13.1 (run 2026-12-25) |
| Environment | `FILLSCORE_API_URL` (required; `https`, or `http` for `localhost` only), and one of `FILLSCORE_API_KEY` (a personal read-only key), `FILLSCORE_TOKEN` (an older, short-lived access token) or `FILLSCORE_DEMO_USER` (a `demo-*` id; no token) |

Another MCP client takes the same command and environment in its own configuration:

```json
{
  "mcpServers": {
    "fillscore": {
      "command": "npx",
      "args": ["-y", "fillscore-mcp"],
      "env": { "FILLSCORE_API_URL": "https://fill-score-kappa.vercel.app", "FILLSCORE_DEMO_USER": "demo-moderate" }
    }
  }
}
```

## The scorecard as an MCP App

`fillscore_score` also offers an interactive scorecard (`ui://fillscore/scorecard.html`, MIME type `text/html;profile=mcp-app`).
It shows only in a **host that renders MCP Apps**. A client without that extension shows the tool's text instead; Claude Code in a
terminal is such a client, so the card will not draw there. The card makes no network request and renders text only.
Honest status (from `mcp-server/README.md`): it has not been tried in a real MCP Apps host. The protocol and the page are tested
against the specification's message shapes with a fake host.
