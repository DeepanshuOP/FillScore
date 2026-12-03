# Release QA images (orders of 2026-12-03, fifth, A1)

Sixteen JPEGs of the production build, Chromium, light theme. Script: `frontend/e2e-shots/release7.ts` (needs `mock-server.ts` on port 3001 for the
server-side share card, and `FILLSCORE_E2E=1 PORT=3101 npm run start`). Every API answer comes from the offline demo build through production
functions (`frontend/e2e-shots/mock.ts`); the demo has 245 orders, 607 fills.

| File | Screen |
|---|---|
| `share-1440`, `share-390` | Public score card of `demo-moderate`: measured grade A, 93.4 (v2.3.0); locked v1 grade B, 84.8; 245 orders, 607 fills |
| `how-it-works-graded-1440` | How it works, steps 2 and 3 (the stamp carries the served grade) |
| `flagged-show-more-1440`, `-390` | Flagged orders with "Show more (5 more)". **Layout fixture:** the demo has 5 flagged orders, so 25 are listed (the 5 repeated with new ids) to draw the button. The figures on these two images are not a finding. |
| `costs-picker-1440` | Period picker on Costs |
| `fills-picker-390` | Period sheet on Fills (phone) |
| `cost-per-day-1440` | Cost per day |
| `fills-against-public-1440` | Fills: "Against public trades" and the coverage card ("at least 503 of 607") |
| `checklist-390` | Onboarding checklist (an account with no orders; the server's own 404 for both scores) |
| `sample-switch-390` | Sample data banner with "Back to your data" |
| `changelog-1440` | Changelog |
| `usage-1440` | Settings > Usage (the service's counts are a QA fixture) |
| `status-390` | Status (venue readings are a QA fixture) |
| `saved-views-390` | Saved views popover on Orders |
| `sample-check-390` | Check an exchange export, sample file |

Provenance of the files: `release7.ts` writes `<state>-<width>-chromium.jpg` (16 states, 32 images); these were copied from its output with the
`-chromium` suffix removed, and `how-it-works-graded-1440` is the 1440 frame at about 900 px of wheel scroll from `e2e-shots/hiw7.ts` (the stamp
reads the grade the offline server served: A, 93.4, January 2024, scoring v2.3.0). QA fixtures that are not measured: the share card's period
("Jan 1 - Jan 31, 2024") and venue ("BINANCE") are fixed strings in `mock.ts`; the Usage and Status figures are hand-set.

Not shown here: the full set of 32 (`.work/release7/`, local only). **WebKit was not run:** Playwright's WebKit build 2388 is not installed on this
host (the cached builds are 2359 and 2370, and an earlier order found the system libraries missing; installing them needs sudo).

Defects found by looking, and fixed: Usage read "1 units an Ask question" (singular fixed, test red first); the saved-views popover touched the right
edge of a phone (collision padding 12 px); the "X" share link was 39 px wide on a phone (minimum 44 px). Pre-existing wording not changed: "better
than the market" in the Costs breakdown.
