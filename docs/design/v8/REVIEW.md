# Design v8: review of the hero and the app Home (step 5)

For Deepanshu. Pages: `/design-lab/v8/home` (hero with the live Trade Inspector) and `/design-lab/v8/app` (app Home). Both run under
`next dev` and answer 404 in a production process without `DESIGN_LAB=1` (checked: `next start` on a production build, every v8 path and
the poster route answered 404). Screenshots and composites are in `.work/design-v8/` (gitignored; the cal.com reference images never
leave `.work`).

## What to open

- `.work/design-v8/shots/home-1440.png`, `home-390.png` (light, full page); `insp-24h|1h|1m|10s|1s|5m.png` (the six zoom levels).
- `.work/design-v8/shots/app-1440.png` (demo-aggressive, populated), `app-moderate-1440.png` (demo-moderate, insufficient-data states and
  the recorded Ask), `app-390.png`, `app-dark-1440.png`.
- Composites next to the reference, in `.work/design-v8/compare/`: `hero-1440.png`, `product-window-1440.png`, `bento-card-1440.png`,
  `app-shell-1440.png`, `hero-390.png`, `app-390.png`, and `headline-variants.png` (the three headlines).

## Headline variants (`?h=a|b|c`; every chip string comes from the manifest, and a test checks the source holds no digit)

| | Headline | Chip values |
|---|---|---|
| **a** (default) | Every fill [tape of its minute] has a cost [+0.76 bps] your exchange never showed. | sparkline of the 3,969 prints of the minute around the fill (decoded on the server from `prints1min.bin`); `+0.76 bps` = `figures.text.effective.bps` |
| b | One fill, [tape] one mid, and [+0.76 bps] between them. | same two |
| c | Every past fill, held against [2,071,461 prints] of its own day. | `source.prints` |

A is the strongest copy and runs to three lines at 1440 (the reference headline has two); B and C fit two lines. Choose.

## Performance, throttled phone profile (5 runs each, median)

Method: Chromium, 390 x 844, device scale 3, touch; CDP Slow 4G (1.6 Mbit/s down, 750 kbit/s up, 150 ms RTT) and CPU 4x; a production
build (`DESIGN_LAB=1 npm run build`, `next start`); LCP and CLS from `PerformanceObserver`, read 6 s after load (so the hand-over from
still to canvas is inside the CLS window). Script: `.work/design-v8/lcp.mjs`.

| Viewport | LCP (median of 5) | Runs | CLS (median of 5) | LCP element |
|---|---|---|---|---|
| 390 phone profile | **1368 ms** | 1408, 1380, 1368, 1344, 1368 | **0** | `h1.v8-display` |
| 1440 x 900 with the same network and CPU | 1400 ms | 1400, 1428, 1380, 1920, 1388 | 0.00002 | `h1.v8-display` |

**The still image is not the LCP element**, against the order's wording. The window sits below the headline, so at both viewports the
headline text paints first and is larger than the visible part of the still. The still (13 to 35 kB webp, a real `<img>` in the server
HTML, `fetchpriority=high`, fixed aspect box) is still what a visitor sees in the window before the canvas takes over, and the hand-over
moves nothing (CLS 0). Both fonts are the page's own subsets (Cal Sans 31.5 kB preloaded; Geist Mono 22.5 kB not preloaded).

## What matches the reference (design language, not assets)

Checked in the composites against the measured values in REFERENCE.md; the tokens in `v8.css` are those values.

- White page, grey tray nav (radius 18, 64 px, 72% fill, blur), dark pill primary button, hairline secondary; 14/12/10 px control radii.
- Pill badge, 80/86.4 display headline, weight 700, tight tracking, inline chips at 0.86 em with radius 16 and the grey fill.
- Two 312 x 64 buttons and a quiet line under them; a window with three dots and an address pill; the single large shadow lives under the window.
- Nested rounding: plate 28 > card 22 > stage 18 > working UI 14 > control 10. Bento cards with a grey stage holding the working UI, bold title, one sentence.
- Pill tab rail with a white sliding indicator (the zoom tabs, the UI | API toggle, the horizon tabs). The app shell: grey sidebar and top bar around one white rounded content area.
- Motion: 100 to 150 ms hovers; the only long motion is the 700 ms zoom, started by a click. Nothing is scroll-linked; reduced motion jumps.

## What differs on purpose

1. **No photo behind the product window.** The reference sets the window on a photograph. Ours sits on white: we have no image we may use,
   and a flat ground keeps the chart's marks the loudest thing. (Open question 2.)
2. **Proof strip instead of customer logos.** Five links to things a reader can check: signed evidence, OpenAPI 3.1, the read-only MCP
   server, `fillscore-metrics` on PyPI, the GitHub repository. No customer names, no testimonials.
3. **Figures are monospace with tabular digits (Geist Mono); the headline face is Cal Sans (SIL OFL 1.1, subset).** Body stays Geist.
4. **Colour carries meaning only in the chart:** buyer-initiated blue, seller-initiated orange (rings), the fill in ink. No accent colour elsewhere; one dark primary button.
5. **Provenance is always on screen:** a line under the window ("Synthetic trader, real Binance prints of 2024-01-03 ...") and the banner on the app page, from the stored `dataSource`.
6. **Numbers are never animated.** No count-up, no rolling digits; the browser computes none (placement of marks is layout of served values).
7. **No advice, past tense.** "Fills ... cost", "was measured", "coincided" rules apply to every string; recorded Ask answers are shown verbatim and labelled "RECORDED ANSWER, NOT LIVE".

## The Trade Inspector

Six tabs (24h, 1h, 1m, 10s, 1s, +5m); a click animates the camera over 700 ms in log-span with cross-faded tiles (instant under reduced motion; no
scroll hijacking). Density cells at 24h and 1h (tint by buyer/seller volume share, alpha by log count), single prints from 1m (filled
circles for buyer-initiated, rings for seller-initiated), the dashed mid, the fill in ink, the two prints that set the mid at 1s with the
effective-cost bracket, and at +5m a signed bracket (impact, realized, effective as lengths in bps; the split point lies outside the
bracket and the page says so). Readouts above the chart come from the manifest strings (Fee `10.00 bps $0.18`, Effective `+0.76 bps +$0.0137`,
Realized and Impact at the chosen horizon). The crosshair finds the nearest print by binary search, shows a line below the chart (also
by Left/Right keys), and the canvas has a text equivalent for each level. A tile that does not load in 10 s leaves the still and says so.
Canvas 2D only (no WebGL). Not verified here: a real screen reader, a physical phone, forced-colors mode, Safari and Firefox.

## The app Home

Same API and the same view models as the production Home, restyled: provenance banner, four tiles, "Where the cost came from" (UI | API toggle
that shows `JSON.stringify` of the served `/audit/orders-summary` body), cost per day (columns, table under a disclosure), coverage, orders
that met a rule, recorded Ask. States are real: skeleton, a "still loading" line at 6 s, a 12 s limit with a plain fallback and a retry,
"insufficient data" and "not computed" where a figure does not exist.

**Limit of the screenshots.** The rebuilt demo (245 orders over a month, real prints) is in Atlas; the public API answered a Cloudflare
challenge to a script and I did not try to get around it. The screenshots use a stand-in that replays answers recorded from the *local e2e
database* (`demo-aggressive` reshaped by the e2e helper to 5 orders). So the page shows small and partly inconsistent test numbers: the grade tile
"A, 94.3" comes from a stored v2 run beside a v1 grade D; the chart has one day; `demo-moderate` has no orders locally, which shows the empty
states. None of that is a design fault. With `scripts/dev.sh` the same page reads the Atlas demo. **I have not seen the 30-column chart.**

## Open questions

1. Headline: A (three lines, strongest), B or C?
2. A photograph or a calm gradient behind the hero window, or keep white? I have no image I may use.
3. The proof strip shows five links; the MCP and PyPI links point at the repository and the package page. Are those the right targets?
4. The app Home's sidebar links to the current (non-v8) pages for Orders, Costs and the rest. Fine for review, or hide them until Phase 3?
5. Dark theme exists for both pages (tokens and screenshots), but the posters for it are generated from the dark canvas once; regenerate if marks change.
6. Please run the app page once against the Atlas demo (`scripts/dev.sh`, open `/design-lab/v8/app`) and tell me what the 30-day chart and the 245-order numbers look like.
