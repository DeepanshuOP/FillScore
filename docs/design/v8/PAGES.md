# Design v8: page inventory and build order

**Note of 2026-12-23:** design v9 built the public pages (home, how it works, demo, docs, verify, 404) and the account pages, and moved the app to the same
colours, type and radii without rebuilding its screens in `AppShell`. What follows is the plan as written before that.

Written 2026-12-19 for step 6 of the v8 order. Every page, its sections in the v8 system (components in `frontend/app/ui/v8/`, rules in
SYSTEM.md), what data it needs, and the order I would build them in. Phase 1 (the hero and the app Home) is built in the lab. Phases 2 and 3
are not started and wait for Deepanshu's review of the hero and the app Home (REVIEW.md).

Rules that hold for every page: past tense, correlation not causation, no advice; every number is a string from stored or served data, the
browser computes none; provenance on every product view; "insufficient data" where nothing was measured; WCAG 2.2 AA, 44 px targets,
visible focus, reduced motion shows final states; no customer logos or testimonials; the lab path stays 404 in production until a page is
promoted (a promotion is its own step and needs Deepanshu's approval, because it changes what the site shows).

Components named below (all exist): NavTray, Button, PillBadge, Card (bento: stage, title, sentence), AppWindow, SegmentedTabs, CodeCard,
ProofStrip, InlineChip, TextReveal, ViewToggle (UI | API), AppShell; plus the Trade Inspector and the app Home parts (`ui/v8/inspector`,
`ui/v8/home`). New components a later phase needs are listed per page and in the last section.

## Phase 1 (built in the lab)

| Path in the lab | Page | State |
|---|---|---|
| `/design-lab/v8/system` | Design system sheet | built |
| `/design-lab/v8/home` | Public home: hero with the live Trade Inspector, proof strip | hero and proof strip built; the sections under it are Phase 2 |
| `/design-lab/v8/app` | App Home | built |

## Phase 2: public pages (build order 1 to 9)

Shared frame for all of them: NavTray (How it works, Methodology, Verify, Docs; Sign in; Open the demo), one `<main>`, a footer on the
dark `#111` surface with the current footer's links (Product, Trust, Docs, Legal), no new links.

| # | Page (current path) | Sections in the v8 system | Data | Notes |
|---|---|---|---|---|
| 1 | **Home** (`/`) | Hero (built). Then: "How a fill is read" as a TextReveal h2 plus three bento Cards (the public prints, the mid, the effective cost), each with a small Inspector stage; "Grades that cannot change silently" (Card with a ViewToggle showing a real signed evidence summary); "For agents" (CodeCard: MCP and OpenAPI calls, tabs); "Methodology in short" (Card row linking to the methodology); closing band with the two buttons; footer | manifest, tiles, the real evidence pack of a demo (served), docs snippets from the docs content | the longest page; build the sections as separate lab routes first, then assemble |
| 2 | **How it works** (`/how-it-works`) | h1 + lead; the one-order walk-through as the Inspector with a step list beside it (SegmentedTabs drive the same six zoom levels); grade explanation in bento Cards | manifest, tiles, `how-it-works` content | replaces the current page's static figure; its grade facts stay as the e2e `how-it-works-grade.spec.ts` asserts |
| 3 | **Methodology** (`/methodology`) | h1; sticky table of contents (new `DocToc`); long-form sections with Cards for formulas; definitions as a two-column list | `methodology.json` | content unchanged; copy tests keep guarding it |
| 4 | **Verify a report** (`/verify`) | h1; a drop zone for an evidence pack (new `FileDrop`); the result as an AppWindow with the check list (signature, hash, version) and the JSON in a ViewToggle | the visitor's file; `/api/evidence/public-key` | no data leaves the browser except the public-key read; states: waiting, passed, failed, unreadable |
| 5 | **Docs** (`/docs`, `/docs/api`, `/docs/mcp`, `/docs/package`, `/docs/quickstart`, `/docs/webhooks`) | docs shell (new `DocsShell`: left nav, right TOC, content); CodeCard for every snippet; markdown renderer restyled | existing `docs/content` and the OpenAPI file | one shell, six pages; the markdown tests stay |
| 6 | **Demo** (`/demo`) | h1; three demo accounts as bento Cards (grade, period, provenance) opening the app Home for each | the three visible demo accounts' served score | no hidden demos |
| 7 | **Share card** (`/share/[userId]`) | a single plate: grade, the four component lines, provenance, a verify link; the Open Graph image follows the same look | served score of a published account | published grades never change silently; keep the OG route's tests |
| 8 | **Status, Evals, Changelog** (`/status`, `/evals`, `/changelog`) | h1; status as a list of rows with state words (not colour alone); evals as tables with the recorded runs labelled; changelog as dated Cards | existing endpoints and content | evals show recorded numbers only, with their dates |
| 9 | **Legal: Terms, Privacy** (`/terms`, `/privacy`) | h1; narrow reading column; TOC | `legal/content.ts` | text unchanged (a legal text is not restyled into new wording) |

## Phase 2b: account pages (same frame, no marketing sections)

| Page | Sections | Notes |
|---|---|---|
| **Log in, Sign up, Forgot password, Reset password, Verify email** (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`) | centred plate with one form; Button primary; inline errors in words with a field reference | auth flows and their e2e specs unchanged; only the surface changes |

## Phase 3: the app (build order 10 to 18), inside AppShell

Frame: AppShell (sidebar: Home, Orders, Costs, Flagged orders, Comparisons, Reports; Settings and Connect under the account block), the
provenance banner above the content, the period picker in the top bar (new `PeriodPicker`, replacing the current one visually; its URL
parameters stay), the three demo accounts' read-only rule.

| # | Page (current path) | Sections in the v8 system | Data | Notes |
|---|---|---|---|---|
| 10 | **Home** (`/app`) | built in the lab (`/design-lab/v8/app`): banner, four tiles, where the cost came from, cost per day, coverage, orders that met a rule, Ask | `/audit/score`, `/v2`, `/orders-summary`, `/cost-by-day`, `/coverage`, `/exceptions`, recorded Ask | promote after review; add the real-user branch (onboarding checklist, "connect" empty state) that the current Home has |
| 11 | **Costs** (`/app/costs`) | four tiles, grade card (ViewToggle with the v2 record), "Where the cost came from", by order type table, cost per day, coverage | as Home plus `orders-summary` by type | reuses the Home parts |
| 12 | **Orders** (`/app/orders`) | filter rail (SegmentedTabs), a table of orders with status words, a drawer with the order's receipt (AppWindow with the Trade Inspector for that order) | `/audit/orders-ledger`, the receipt (`OrderReplay`) | the Inspector for any order needs its own tiles built offline; until then the receipt keeps its current figures |
| 13 | **Fills** (`/app/fills`) | table of fills with provenance of each price; paging | `/audit/fills` | same table component as Orders |
| 14 | **Flagged orders** (`/app/flagged`) | summary line, list of orders that met a rule with the rule's name, review state (open, reviewed, dismissed; read-only on demo accounts) | `/audit/exceptions` | state shown by word and mark, never colour alone |
| 15 | **Comparisons** (`/app/compare`) | ranked groups with intervals (a small interval plot, new `IntervalRow`), "too few to tell" rows | `/audit/rankings` | rank only with the minimum number of orders |
| 16 | **Reports** (`/app/reports`) | evidence panel, score record with Verify, rule-based details (Disclosure) | `/audit/v2`, evidence endpoints | signed packs; the verify action is unchanged |
| 17 | **AI review** (`/app/review`) | the council run as a transcript in an AppWindow; every number from code, labelled | `ml-service` agents | an LLM never originates a number: the existing overwrite step stays |
| 18 | **Check an exchange export** (`/app/check`) | FileDrop, result Card, the same states as today | local file only | |
| 19 | **Settings and Connect** (`/app/settings`, `/app/connect`) | forms in Cards; key-permission check result in words; read-only keys only | existing endpoints | secrets are never shown or logged |

## New components needed after Phase 1

`DocToc`, `DocsShell`, `FileDrop`, `PeriodPicker`, `DataTable` (sortable header, sticky head, row drawer), `IntervalRow`, `Footer` (dark surface),
`FormField` (label, hint, error). Each follows the system's tokens, gets a test first, and is added to `/design-lab/v8/system`.

## Build order and gates

1. Gate A (now): Deepanshu reviews the hero and the app Home.
2. Phase 2 in the order of the table: Home sections, How it works, Methodology, Verify, Docs, Demo, Share, Status/Evals/Changelog, Legal. Each is a lab route first (404 in production), then compared with the existing page for content parity (the existing page's tests are the checklist).
3. Gate B: Deepanshu reviews the public pages.
4. Phase 3 in the order of the table, Home first (promotion of the lab page), then Costs, Orders, Fills, Flagged, Comparisons, Reports, AI review, Check, Settings.
5. Gate C: Deepanshu reviews the app; promotion of any page to its production path is a separate step with his approval, after the existing e2e specs pass against it.

Risks to plan for: the Inspector for an arbitrary order needs per-order tiles (built offline from stored prints; the pipeline exists in
`ml-service/design_v7`, the serving does not); the rebuilt demo's data is in Atlas only, so every app page is reviewed against it through
`scripts/dev.sh`; the older design's CSS and the v8 CSS must not meet on one page (v8 is scoped to `[data-v8]`, and a promoted page drops the older layout).
