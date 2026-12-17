# Design v6, D3: three directions

Order of 2026-12-18, phase D3. Three clickable prototypes of one system (`DIRECTION.md`), so Deepanshu can choose. They are prototypes:
they live under `/design-lab/v6/*`, answer 404 in a production build, and change no production page. Each shows what the order asked
for: the landing hero with its motion, one scroll section with a reveal and a transition into the next, the demo section with the fixed
loading behaviour, and the app Home screen with real demo data from the API.

| | Landing | Home screen |
|---|---|---|
| Index | `/design-lab/v6` | |
| A "Ledger" | `/design-lab/v6/a` | `/design-lab/v6/a/app` |
| B "Instrument" | `/design-lab/v6/b` | `/design-lab/v6/b/app` |
| C "Plate" | `/design-lab/v6/c` | `/design-lab/v6/c/app` |

Add `?theme=dark` (A, B) or `?theme=light` (C, which opens on ink) to any page. Run it: `cd frontend && npm run dev`, then open the
paths above; the API calls go through the app's own `/api` rewrite, so start it with `BACKEND_PROXY_URL=https://fillscore-api.onrender.com`
and `NEXT_PUBLIC_API_URL=` (empty) set (see "How the data got there").

## What all three share

- **Data.** The three demo cards print the served `GET /api/audit/v2` and `/api/audit/orders-summary` answers; the Home screen prints
  `orders-summary`, `v2`, `cost-by-day` and `orders-ledger`, through the production view models (`describeHeadline`, `gradeView`,
  `kpiTiles`, `costByDayView`, `ledgerRows`, `barRows`, `niceTicks`, `money`, `bps`). No figure is computed in the page, none is typed in,
  and none moves: a number is printed once at its served value (no tween, no count-up; `app/lib/motion.test.ts` still passes).
- **Provenance on every number.** "Synthetic trader, real Binance prices" under each card and receipt, the production banner text
  ("Demo account · synthetic trader, real Binance prices · read-only") on every Home screen, a source line under the figure strip, and
  "Scoring v2.3.0, January 2024" under each grade.
- **The grades printed are v2.3.0, not the locked v1 grades.** Served 2026-12-17: `demo-disciplined` A 93.7 (93.67696), `demo-moderate`
  A 93.4 (93.40556), `demo-aggressive` A 94.3 (94.34970). All three are an A under v2. The locked v1 grades (A, B, C) are untouched and
  not shown. Observation for the build: the landing's "three traders, three outcomes" story that v1's A, B, C told does not hold with
  these three A's; the copy has to talk about costs (`$20.39`, `$52.08`, `$62.36`) instead.
- **The loading rule (DIRECTION.md 5.3), implemented.** One cheap `GET /health` on mount wakes the free server; each card runs up to three
  attempts of 25 s; a skeleton with the final layout at once and the words "Reading the audit."; at 3 s "The server is starting (free tier,
  up to a minute). Figures appear when it answers."; at 8 s a stored copy of the served answers, labelled "Stored copy of 2026-12-17. Live
  figures have not arrived yet." with a Retry; a live answer replaces anything; three failed attempts end in "Stored copy of 2026-12-17.
  Live figures could not be loaded." and a Retry. Nothing says "LOADING", nothing runs for ever. The state machine is pure code with its
  own tests (`design-lab/v6/loadMachine.test.ts`, 10) and the stored copy is checked against the hand values above
  (`savedCopy.test.ts`, 5). Pictures: `.work/design-v6/{a,b,c}-states-{1-skeleton,2-words,3-stored-copy}.png`.
  The word is "stored", not "saved": the app's copy scan rejects "saved" (it reads it as savings language).
- **Hero text is server-rendered.** The `h1` is in the HTML the server sends (a test fetches the raw HTML and finds it), so LCP does not
  wait for the API.
- **Reduced motion.** With `prefers-reduced-motion: reduce` GSAP, ScrollTrigger, SplitText and Lenis are never loaded, every start state
  is set in JavaScript (never in CSS) so the page is its finished frame, and a test checks no split lines, no clip-path and no smooth scroll.
- **Where the code is.** Scenes `frontend/app/components/marketing/v6/{SceneA,SceneB,SceneC}.tsx` with `a.css`, `b.css`, `c.css`, `shared.tsx`
  and `useV6Motion.ts` (GSAP, ScrollTrigger, SplitText and Lenis by dynamic `import()`, marketing folder only, as `motion.test.ts` demands);
  lab pages, hooks and the shared Home screen in `frontend/app/design-lab/v6/`.

## How the data got there (a decision to confirm)

The e2e database (local `mongod`) holds a small old demo, not the rebuilt production demo, and I may not seed anything. So the prototypes
read the hosted API's public demo routes: read-only `GET`s, no credential, the same calls any visitor's browser makes. The stored copy in
`design-lab/v6/saved/demo-cards.json` (17.8 kB, dated 2026-12-17, served bodies unedited) was fetched the same way. Nothing was written
anywhere. Measured the same day: `GET /health` on the sleeping free service answered after **27.57 s**; the later calls took 0.2 to 1.5 s.
That cold start is why an attempt waits 25 s, not the 10 s the first draft of DIRECTION.md said.

## Measured numbers

One machine (WSL2, Chromium from Playwright), production build served by `next start` on localhost, the hosted API woken first.
Profile: Slow 4G (1.6 Mbit/s down, 750 kbit/s up, 150 ms round trip), CPU 4x slower, 390 x 844 at 2x, 5 runs per direction, one fresh
browser context per run. LCP and CLS are the browser's own `largest-contentful-paint` and `layout-shift` entries (shifts after input
excluded), read 14 s after load (past the data, the headline reveal and the 8 s rule), then again after scrolling the whole page in 12
steps. Raw: `.work/design-v6/metrics-{a,b,c}.json`; script: `frontend/e2e-v6/capture.spec.ts`.

| | LCP median (5 runs) | LCP element at 390 | CLS hero | CLS whole page | JS transferred in 5 s |
|---|---|---|---|---|---|
| A Ledger | **1400 ms** (1388 to 1424) | the receipt's provenance line | **0.0005** | 0.0005 | 267.0 kB |
| B Instrument | **1404 ms** (1360 to 1412) | the `h1` | **0** | 0 | 273.0 kB |
| C Plate | **1416 ms** (1408 to 1424) | the lead paragraph | **0.002** | 0.002 | 266.9 kB |
| budget (DIRECTION.md 6) | at most 2500 ms | | at most 0.05 | | |
| production `/` today, same method | not measured here | | | | 229.2 kB |

All three meet the LCP and CLS budgets on this profile. What the numbers do not say:

- **Localhost is not Vercel.** The server is on the same machine, so time to first byte is near zero; the 150 ms round trip and the
  bandwidth limit are emulated, the edge network and image or font hosting are not. Treat LCP as comparable between the three, not as
  a forecast for production. The spread between directions (16 ms) is inside the run-to-run noise.
- **Not measured:** frame rate or jank during the scrubbed sections (A's torn strip, B's pin, C's clip-path), INP, WebKit and Firefox,
  a real phone. `clip-path` animates on the main thread (paint, not composite); C's inversion is the one most likely to drop frames on a
  weak phone. That needs a trace on a real device before the build.
- **JS transferred** is all script bytes in the first 5 s after load, including the GSAP, SplitText, ScrollTrigger and Lenis chunks that
  arrive after first paint, measured the same way on the production landing page (229.2 kB). The prototypes carry 38 to 44 kB more (the
  Home screen blocks and their view models, 3 scenes' worth of code split per route). DIRECTION.md's budget (`/` at most 260 kB gzip) is
  stated for Next's "First Load JS", which this method does not isolate, so **the budget is not proven for any direction**; the build has
  to check it with the real number.
- The first smoke run of the production build failed 9 of 15 tests because the browser called `http://localhost:3001` (an environment
  variable baked in at build time), not because of the pages; rebuilt with `NEXT_PUBLIC_API_URL=` empty they passed. Final smoke: 18 of
  18 passed (`e2e-v6/smoke.spec.ts`: server-rendered h1, served grades and cards, Home figures, the late answer, the failed answer,
  reduced motion; each of A, B, C).

## Screenshots and videos

All in `.work/design-v6/` (gitignored, local). Names: `{a|b|c}-{light|dark}-{1440|390}-{1-hero|2-section|3-demos|4-home}.png`
(48 files; for C, "light" is the paper theme and "dark" is the default ink). Videos, a slow scroll through the landing page at the
named width, light theme: `{a|b|c}-light-1440.webm` (6.6, 7.6, 8.1 MB) and `{a|b|c}-light-390.webm` (2.4, 2.6, 2.6 MB). For B the
section picture is taken inside the pinned window, so it can show a cross-fade half done.

---

## A. Ledger

**Idea.** FillScore's own objects are the design: the receipt, the stamp, the torn edge. Warm paper ground, ink, one orange pen
(`#C2380A` on paper, `#FF7E4A` on the dark ground). The headline is set in Instrument Serif; Geist carries text; Departure Mono prints
the receipt. Motion model **"printing"**: the headline rises line by line from a mask, the receipt prints in from the top (a clip-path
reveal, 1.1 s), the three steps appear once each, and a torn strip slides up under the scroll (scrubbed) into the demo section.

**Landing.** Hero: serif headline "Every fill, held against the market of that second." and, beside it, a receipt of the demo account
"Mixed orders, mixed hours" (orders 245, total cost $52.08, cost 11.7 bps, execution grade A 93.4, "Scoring v2.3.0, January 2024.
Not signed.") filled from the API. Scroll: "How a fill is read." in three numbered steps (reveal), then the tear (transition), then the three
demo cards with the grade as a large serif letter in orange.

**Home.** A top bar instead of a sidebar, a serif title, raised paper tiles, one black column chart, two ranked tables side by side.

**References** (`RESEARCH.md`): principle 2 (paper and ink is the brand) and 5 (numbers are still); Vonder's full-width serif as the brand
moment and the serif or italic accent of Resend, Voyc and Trustly to separate voice from interface; Slate's warm off-white ground and
period rhythm; Grail's idea of cards as objects, which here are receipts.

**For.** The strongest continuity with what FillScore already is; the receipt is a unique object nobody else on the research list has;
the quietest motion of the three; the most legible numbers on paper at 390.

**Against.** A fourth font family (Instrument Serif, two files of 23.7 and 24.2 kB) and a new dependency under rule 8: it needs
Deepanshu's approval (OFL, free; licence text in `design-lab/v6/fonts/INSTRUMENT-SERIF-OFL.txt`, row in `THIRD_PARTY_LICENSES.md`). A serif
at 28 to 36 px for figures reads well but is not a "data" face; the Home chart and tables carry the weight there. The receipt is below the
fold at 390 (the headline and two buttons come first). The torn-edge `clip-path` is a static shape; only its slide is scrubbed.

## B. Instrument

**Idea.** The product is the page. Cool neutral ground, a light-weight Geist headline (300), one blue (`#1D5FC4`, `#6DA7EC` on dark),
soft elevation. Motion model **"depth"**: the Home preview rises and settles; a window pinned for about two and a half screens of scrolling swaps between
three views of the same audit (cost per day, costliest orders, where the cost came from) as the page scrolls, with the left column
following the step; then the window recedes and the demo cards come in.

**Landing.** Hero: "What every fill cost, written down." beside a window showing the real Home strip for `demo-moderate` (total cost
$52.08, fees $41.98, unfilled orders modelled $10.63, grade A 93.4) with the provenance banner inside it. Scroll: "One audit, three
views." (pinned, scrubbed, cross-fade) into the cards.

**Home.** A 240 px sidebar listing the real destinations (not linked in the prototype), a dense 12-column grid, hairline tiles, chart
across the full width and the two tables below.

**References:** principle 3 (show the real product, with real demo data: Linear, Ramp, Plausible), Vercel's and Plausible's dashboard
picture in the hero (here with the source labelled, which neither does), Stripe's light display weight (principle 4).

**For.** The landing and the app are visibly the same thing, so the build shares the most code and the least has to be designed twice.
Highest trust per square centimetre: the visitor sees an audit, with sources, before anything else. Easiest to keep consistent in the
dark theme.

**Against.** Closest to the genre (a pale blue-grey SaaS page with a product window); it is the least distinctive of the three and the
one most easily mistaken for a template. The pin and scrub only run from 900 px up; on a phone the three views stack, so the signature
moment is desktop only. The cross-fade shows both views for a moment (a half-done frame is in `b-light-1440-2-section.png`); shortening
the overlap is a tuning item. The hero window is empty (skeleton) until the API answers, with its height reserved (CLS 0). The costliest
six orders of this account are all unfilled orders ("modelled, not paid"), so that table reads oddly until the copy explains it.

## C. Plate

**Idea.** A poster. Ink ground, cream ink, Cabinet Grotesk 900 at up to 190 px, and one signal red used only for the grade. The giant
grade letter is the hero object and is printed from the served grade (never counted up). Motion model **"plate"**: the headline words
rise from masks; at the end of the hero a paper plate grows from a thin inset strip (rounded corners) to the full width under the scroll
(scrubbed `clip-path`), inverting the ground from ink to paper for "What it records."; the next section returns to ink.

**Landing.** Hero: "Audit the fill. Not the future." at poster scale, the lead sentence and buttons bottom left, bottom right the
grade "A", "93.4 of 100", "$52.08 over 245 orders, 11.7 bps" and the provenance line. Section: three numbered facts on paper. Demos: red
letters on ink cards.

**Home.** No sidebar; the title at 56 to 120 px, figures with a 3 px rule above each, hairline tables.

**References:** principle 4 (display type that carries the page), Grail's black ground and huge headline (its ground is "too dark for body
text", so the body here is cream `#F1EDE4` at 16.95:1 and the muted text `#A9A599` at 8.04:1; the red `#FF5A3C` is 6.39:1 on ink. Computed from the
colours in `c.css`; the pairs of all three directions are in `DIRECTION.md` 2.2, and I re-computed 14 pairs from the stylesheets' own values (muted text and accent on each direction's ground and card, both themes): the lowest is 4.58:1; the banner colours were not re-computed), Vonder's full-width wordmark, Teamtailor's one short
line as the hero statement, Slate's period rhythm.

**For.** The most memorable first second; the page can be read as a picture at any size; the shortest build (two weights, one ground,
no illustration); the hero is cheap to render (LCP 1416 ms is text).

**Against.** The loudest voice for a product whose promise is a calm audit; "Not the future." is a strong line and has to be cleared as
copy (it states what the product refuses, in the present tense, not advice). Cabinet Grotesk ships 700 and 900 only (`fonts.test.ts`), so
there is no light weight for small display text. Poster type is hard to carry into the dense app; the Home variant keeps the strong
headline and rules but the density comes from the shared blocks. A default dark ground departs from the paper brand and from the app's
current default; the paper theme exists (`?theme=light`). The scrubbed `clip-path` is the heaviest paint of the three (see "Not measured").

---

## Trade-offs side by side

| | A Ledger | B Instrument | C Plate |
|---|---|---|---|
| New dependency | Instrument Serif (OFL, needs approval) | none | none |
| Distinct from the genre | high | low | high |
| Shares most with the app | medium | high | low to medium |
| Signature motion | printed receipt, torn strip | pinned window, cross-fade | ground inversion |
| Heaviest paint | receipt clip-path (once) | pinned window (scrub, opacity and transform) | clip-path inversion (scrub) |
| Mobile | whole story works, receipt below the fold | pin off, three views stack | works, poster type scales by `clamp` |
| LCP / CLS (this profile) | 1400 ms / 0.0005 | 1404 ms / 0 | 1416 ms / 0.002 |
| Risk | font approval, serif for figures | looks like a template | tone, paint cost on weak phones |

A mix is possible and cheap, because all three share one data layer and one set of Home blocks: for example B's Home with A's landing.

## Not done, and open

- No video of real third-party motion was possible in D1 (stills only); these videos are of the prototypes.
- The three prototypes were checked in Chromium only; WebKit and Firefox are not installed here.
- The app screens other than Home (Costs, Orders, Fills, Check an export, Settings) are not prototyped: the order asked for Home only.
- The warnings count of `npm run lint` went from 27 to 30 (two `set-state-in-effect` notes in the lab hooks, one on the motion hook); 0 errors.
- Open decisions are in `DIRECTION.md` section 8 (seven items). New from D3: use of the live API for prototype data (above), the font
  approval for A, and the budget check for `/` (not proven above).
