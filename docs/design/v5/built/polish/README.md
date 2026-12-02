# Production polish, as built (production build, 2026-12-03: loading states and AI review)

Six JPEGs of `next build` + `next start`, made by `frontend/e2e-shots/polish6.ts` (`npx tsx e2e-shots/polish6.ts` against a production server on port 3101).
Every API answer comes from the offline demo fixtures (`e2e-shots/mock.ts`: demo-moderate, a synthetic trader on real January 2024 prices); no database and no network.
The "loading" images hold the answers back (a second route that waits 20 s, then hands the request on to the fixture) and capture 1.5 s after the page began, so they show the first paint a visitor sees before the data arrives.

| File | Screen | What it shows |
|---|---|---|
| `fills-loading-1440.jpg` | Fills, data still pending, 1440 | Four tile skeletons and the table's final columns with skeleton rows. No "0 fills", no "Showing 0 to 0 of 0", no period, no hidden-column notice. |
| `fills-loaded-1440.jpg` | Fills after the data arrived, 1440 | The same page with its figures: 607 fills, the same columns. |
| `fills-loading-390-phone.jpg` | Fills, data still pending, 390 | The phone layout of the same loading state. |
| `ai-review-loading-1440.jpg` | AI review of a demo account, recorded run still pending, 1440 | "Loading the recorded run." and four skeleton cards (the audit is already on the page, as it is for a demo visitor, whose first figures come from the server). It replaces "Idle" on every card. |
| `ai-review-recorded-1440.jpg` | AI review, run loaded, 1440 | The Benchmark card says in code that it is not available for this account (the stored public trades cover a few seconds around each order, not the 5 minutes the benchmark needs). The recorded model text is behind a closed "Show the recorded text" control under its "Language model" heading. |
| `ai-review-recorded-text-1440.jpg` | AI review, Liquidity card's recorded text opened | The recorded text, verbatim. |

Two things these images show that need saying:

- **The opened recorded text still contains ">-0.01 bps"** (Liquidity card, in `ai-review-recorded-text-1440.jpg`). That sentence was written by the language model in a committed recording and is never edited; the page keeps it behind the control and prints, above the control, that the text states a figure that rounds to zero in a form the page no longer prints. The formatter that produces the form lives in `ml-service/agents/render.py` and also defines how recordings are grounded, so it was not changed; see "Waiting for Deepanshu" in `docs/PROGRESS.md`.
- The full-page images (`ai-review-recorded-*`) show the sidebar again part-way down. That is an artifact of the full-page capture (not checked further); the page itself has one sticky sidebar.

What these images do not show: a real signed-in account's data, the live site, or the pages in motion.
