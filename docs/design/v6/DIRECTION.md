# Design v6, D2: system spec (2026-12-17)

Orders of 2026-12-18, Phase D2. This is the specification the full build follows after Deepanshu picks one of the three directions
in `DIRECTIONS.md`. It is a spec, not a change: no production page, token file or dependency is touched by this order. The research
behind it is `RESEARCH.md` (its ten principles are cited as P1 to P10). Where a number below is a target, it says so; where it is a
measurement, it names the file or the date.

The three directions share everything in this file except a short, named list of overrides (section 2.3): accent, ground tone,
display face, radius and the motion model of the marketing pages. That keeps the choice about expression, not about rules.

## 1. Brand idea, voice and copy

**Brand idea.** FillScore is an audit you can verify. It takes a trader's past fills, holds each one against the public market of that
second, and writes down what it cost, in the manner of a printed receipt: precise, calm and transparent. The design language
therefore behaves like a good audit report: every figure sits beside its source and its provenance label (P1), the page says what it
found in the past tense and stops (P9), nothing moves that is a number (P5), and the loudest object on any page is a real one, the
receipt or the stamp, never an illustration (P2). Trust is built by showing the working, not by decoration.

**Voice and copy rules** (these restate `CLAUDE.md` rules 1, 6 and 7; `adviceCopyAll.test.ts` enforces the wording ban on every
non-test source under `frontend/app`):
1. **Past tense, findings only.** "Eleven orders paid more than the quote." Never "could save", "should", "route flow to",
   "improve", "optimise", "avoid". No future tense about trading.
2. **Correlation, never causation.** "Coincided with", never "caused", "due to", "because of".
3. **Plain, short sentences.** One idea per sentence, at most 20 words in a heading, no jargon without its gloss (bps is glossed once
   per page). Sentence case everywhere; no all-caps text under 13 px; no letter-spaced caps under 12 px.
4. **Name the source and the state.** Every figure is one of: *measured*, *modelled*, *insufficient data*, *not computed*. Words and
   shape carry the state; colour only repeats it. Never a zero or a dash for a missing figure.
5. **Provenance in words.** Demo: "synthetic trader, real Binance prices, read-only". Receipts: NOT SIGNED for demos. The label sits
   within one line of the number, in text at least 12 px.
6. **No superlatives and no social proof we do not have.** No logo row, no "trusted by", no count of users (`docs/SRS.md` section 11,
   item 1: no real user has been scored). A claim on a marketing page links to the file or test that makes it true.
7. **Errors say what happened, why, and what the visitor can do.** "The demo audit did not load: the server is starting. Try again."
8. **Two-tone statement** (the one marketing flourish borrowed from Stripe and Trustly): the finding in ink, its gloss in graphite.

## 2. Tokens

Values live in `frontend/app/ui/tokens.css` (contrast-tested by `app/ui/contrast.test.ts`, both themes); the full build edits that file
and its test, never a TypeScript copy. The values below are the v5 tokens that already pass, plus the direction overrides.

### 2.1 Type

**Pairing and licences.**

| Role | Face | Licence | Status |
|---|---|---|---|
| UI, body, tables, axis labels | Geist Sans (variable, Latin subset 35.8 kB, `geist` 1.9.2) | SIL OFL 1.1, text in `frontend/app/fonts/GEIST-OFL.txt`; no Reserved Font Name (`docs/design/v5/FONT_SUBSET.md`) | in use |
| Display (headlines, KPI figures) | **Direction A:** Instrument Serif 400 and italic; **B:** Geist Sans at weight 300 to 400; **C:** Cabinet Grotesk 700 and 900 | Instrument Serif: SIL OFL 1.1, `github.com/google/fonts` `ofl/instrumentserif` (`METADATA.pb` license "OFL", added 2023-03-22, `OFL.txt` read 2026-12-17); Cabinet Grotesk: ITF Free Font License (Fontshare), recorded 2026-11-20 in `app/fonts.ts` | A: new, not yet added; B: in use; C: in use |
| Receipt, stamp, ids, hashes | Departure Mono 1.500 | SIL OFL 1.1 (`app/fonts.ts`) | in use |

At most **three** font files load on any page (one UI, one display, one mono if the page has a receipt); every declared file is
preloaded, so the budget in section 6 counts them. `font-display: swap` with the size-adjusted fallback already in `app/fonts.ts`.
Tabular, lining figures everywhere (`font-feature-settings: "tnum" 1, "lnum" 1`, already on `body`).

**Scale** (px size / line height; body is 16, nothing is under 12):

| Token | Size / line | Weight | Tracking | Use |
|---|---|---|---|---|
| `caption` | 12 / 16 | 400, 500 | 0 | captions, axis ticks, source lines, table headers (sentence case) |
| `ui` | 14 / 20 | 400, 500 | 0 | controls, table cells, sidebar |
| `body` | 16 / 24 | 400 | 0 | all running text, card sentences, explanations |
| `lead` | 18 / 28 | 400 | 0 | the sentence under a page title, hero subline |
| `h4` | 20 / 28 | 500 | -0.01em | card titles |
| `h3` | 24 / 32 | 500 to 700 | -0.02em | app page title |
| `h2` | 32 / 38 | 500 | -0.025em | marketing section heads |
| `h1` | 44 / 48 | 400 to 700 | -0.03em | marketing page heads |
| `display` | clamp(40px, 6.2vw, 92px) / 0.98 | per direction | -0.04em | landing hero only |
| `figure` | 28 / 32 | display face | -0.02em | KPI figures (tabular) |

*Deviation from v5, stated:* v5 sets the app body at 14 px. v6 sets **running text at 16 px everywhere** (the order's rule) and keeps
14 px for table cells and controls only, where density is the point. Caption at 12 is the floor; `e2e-shots/audit5.ts` keeps measuring
text under 12 px and phone tap targets and must stay at 0 for both.

### 2.2 Colour, spacing, grid, radius, elevation, borders

**Colour roles** are v5's (`surface`, `raised`, `overlay`, `ink`, `graphite`, `rule`, `edge`, `action`, `accent`, `focus`,
`insufficient`, `danger`, `banner`, `series-1..3`, `grid`, `axis`). Money is never coloured good or bad. A colour never carries
meaning alone (shape and words do). The grade stamp is ink or accent, never a traffic light.

**WCAG 2.2 AA pairs, computed 2026-12-17** (ratio = (L1 + 0.05) / (L2 + 0.05), WCAG relative luminance; need 4.5 for text, 3 for
large text and for the parts of a control or a focus indicator). These are the pairs the contrast test must hold in the full build.

Baseline app palette (both themes; used by every direction inside the app):

| Pair | Light | Ratio | Dark | Ratio |
|---|---|---|---|---|
| ink on raised | #0B0B0B on #FFFFFF | 19.68 | #F0EFEC on #1A1A19 | 15.15 |
| ink on surface | #0B0B0B on #F4F4F2 | 17.87 | #F0EFEC on #0E0E0D | 16.80 |
| graphite on raised | #5F5E59 on #FFFFFF | 6.50 | #AAA9A0 on #1A1A19 | 7.37 |
| graphite on surface | #5F5E59 on #F4F4F2 | 5.90 | #AAA9A0 on #0E0E0D | 8.18 |
| accent text on raised | #B93C12 on #FFFFFF | 5.65 | #F6844F on #1A1A19 | 6.91 |
| accent text on surface | #B93C12 on #F4F4F2 | 5.13 | #F6844F on #0E0E0D | 7.66 |
| on-action on action | #FFFFFF on #111110 | 18.89 | #111110 on #F0EFEC | 16.43 |
| control edge (3:1) | #8A8882 on #FFFFFF | 3.54 | #7A776F on #1A1A19 | 3.89 |
| focus ring (3:1) | #2A78D6 on #FFFFFF | 4.42 | #6DA7EC on #1A1A19 | 6.96 |
| insufficient-data text | #7A5608 on #FFFFFF | 6.64 | #D9A441 on #1A1A19 | 7.74 |
| danger text | #A3221A on #FFFFFF | 7.50 | #F2685E on #1A1A19 | 5.74 |
| banner text on banner | #5A4210 on #FFF7E6 | 8.87 | #F3DFAE on #2A2312 | 11.86 |

Direction overrides (marketing ground and accent; the app keeps the baseline above unless the direction says otherwise):

| Pair | A "Ledger" | Ratio | B "Instrument" | Ratio | C "Plate" | Ratio |
|---|---|---|---|---|---|---|
| ink on ground, light | #121210 on #F3F2EE | 16.74 | #0E1116 on #F6F7F9 | 17.64 | #121210 on #F3F2EE | 16.74 |
| graphite on ground, light | #6B6A66 on #F3F2EE | 4.83 | #566072 on #F6F7F9 | 5.92 | #5F5E59 on #F3F2EE | 5.80 |
| accent text on ground, light | #C2380A on #F3F2EE | 4.85 | #1D5FC4 on #F6F7F9 | 5.62 | #C2380A on #F3F2EE | 4.85 |
| on-accent button, light | (ink fill) | 18.09 | #FFFFFF on #1D5FC4 | 6.02 | (ink fill) | 18.09 |
| ink on ground, dark | #EEECE6 on #1C1B19 | 14.57 | #ECEEF1 on #0B0D10 | 16.74 | #F2EFE8 on #0A0A0A | 17.24 |
| graphite on ground, dark | #A6A39B on #1C1B19 | 6.83 | #99A3B1 on #0B0D10 | 7.62 | #A9A69E on #0A0A0A | 8.14 |
| accent text on ground, dark | #FF7E4A on #1C1B19 | 6.83 | #6DA7EC on #0B0D10 | 7.77 | #FF7E4A on #0A0A0A | 7.86 |
| control edge, light / dark | #8A8882 on #F3F2EE / #7A776F on #1C1B19 | 3.16 / 3.85 | #8590A0 on #FFFFFF / #6B7585 on #14171B | 3.23 / 3.86 | #8A8882 on #F3F2EE / #77746C on #0A0A0A | 3.16 / 4.24 |

The grade stamp's large letters (A: #DE3F0B on #F3F2EE) are 3.89, valid as large text only; they are always repeated as text in the
accent that passes 4.5 (`docs/design/v5` rule, kept). Decorative lines (`rule`, `grid`, `axis`) stay under 3:1 and are never the
border of a control. Light-theme chart green is under 3:1 on white, so a green segment always carries a direct text label.

**Spacing** (4 px base): 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. Section padding on marketing: 96 at 1440, 64 at 390. Card padding 24
(16 at 390). Control height 40 (44 at touch widths, see 5.2).

**Grid.** Marketing and app content:
- **1440:** 12 columns, 64 px side margins, 24 px gutters, content width 1312 (column 87.33 px: (1312 - 11 x 24) / 12). Reading
  column 8 columns (about 760 px). The app adds a 248 px sidebar (64 px rail from 1024 to 1279) and lays the 12 columns in the rest.
- **768:** 8 columns, 32 px margins, 16 px gutters (column 74 px).
- **390:** 4 columns, 16 px margins, 16 px gutters (column 77.5 px: (390 - 32 - 3 x 16) / 4).

**Radius:** 4 (chips, inputs in dense tables), 6 (controls), 8 (cards in the app), 12 (marketing cards, direction B and C), 999 (pills,
only A and B nav). **Elevation:** four levels, each a token: 0 flat (border only), 1 card (`--ui-shadow`), 2 popover (`--ui-shadow-float`),
3 modal (float plus a 40 percent scrim). Dark theme uses borders and surface steps instead of shadows (as v5 does for level 1).
**Borders:** 1 px `rule` for separators; 1 px `edge` (3:1) for any control's boundary; focus is a 2 px ring plus 2 px offset in `focus`.

### 2.3 What a direction may override

Accent hue (within the ratios above), marketing ground tone, display face, radius step on marketing cards, the marketing motion model
(section 3.4), and the hero composition. It may **not** override: the roles, the 12 px floor, the 16 px body, the copy rules, the
no-number-tween rule, the provenance labels, the 44 px targets, the focus ring, or the budgets.

## 3. Motion system

### 3.1 Tokens

| Token | Value | Use |
|---|---|---|
| `--m-instant` | 0 ms | state changes the user must read at once (validation, selection) |
| `--m-fast` | 120 ms | hover, press, focus ring, toggle |
| `--m-base` | 200 ms | app menus, popovers, tabs, route cross-fade (app) |
| `--m-reveal` | 500 ms | marketing section reveals, route cross-fade (marketing, 300 ms) |
| `--m-hero` | 900 ms | hero headline lines (stagger 80 ms), the one hero entrance |
| `--m-long` | 1,200 ms | the one scroll-linked section transition per marketing page (scrubbed, so it has no duration of its own) |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | everything that enters (v5's `--ui-ease-out`) |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | movement on screen (v5's `--ui-ease-in-out`) |
| `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | sheets and drawers (v5's `--ui-ease-drawer`) |
| GSAP `expo.out` | built in | SplitText line reveal, the one existing marketing ease |

Only `transform` and `opacity` (and `clip-path` on marketing) are animated; never width, height, top or left, so the effect cannot
shift layout (CLS) and runs on the compositor.

### 3.2 Where motion is allowed, and its reduced-motion form

| Zone / effect | Allowed | Specification | `prefers-reduced-motion: reduce` |
|---|---|---|---|
| Marketing hero | yes | headline lines rise from a mask (`yPercent` 105 to 0, `--m-hero`, `expo.out`, stagger 80 ms); the hero object (receipt or product window) fades and rises 24 px in `--m-reveal`, once | the finished frame is drawn at load; nothing moves |
| Marketing section reveal | yes | opacity 0 to 1 and `y` 24 to 0, `--m-reveal`, once, ScrollTrigger `start: 'top 85%'` | finished frame |
| Marketing scroll-linked transition | one per page | ScrollTrigger scrub or pin, only under `components/marketing/`, only `transform`, `opacity`, `clip-path` | the two sections stack with no scrub, no pin |
| Smooth scroll (Lenis) | marketing only | lerp 0.11; touch stays native (Lenis `syncTouch` is off by default); off on any page that has an inner scroller unless it carries `data-lenis-prevent` | native scroll |
| Route transition | yes (both) | React `<ViewTransition>`, cross-fade: app `--m-base`, marketing 300 ms; no slide in the app | none: the page changes at once |
| Hover and press | yes | hover: border or background tone change, `--m-fast`; press: `scale(0.98)`, `--m-fast`; marketing cards may lift 2 px | tone change only, no transform |
| Menus, popovers, dialogs | yes | Radix `data-state` fade plus 4 px offset, `--m-base`, `--ease-out`; origin at the trigger | opacity only, or none |
| Toasts (Sonner) | yes | slide 8 px, `--m-base` | opacity only |
| Loading skeletons | yes, static | a flat grey block with the final layout; a slow opacity pulse (1.2 s, 0.6 to 1) only after 600 ms | static block |
| A chart as a whole | fade in once, `--m-reveal` | the chart appears as one object; marks, axes and labels carry their final values from the first frame | finished frame |
| **Tables** | **no** | rows appear with the page; sorting re-orders without animation | same |
| **Numbers** | **no** | see 3.3 | same |
| **Forms** | **no** | inputs, validation and submit states change at `--m-instant`; focus ring at `--m-fast` | same |

### 3.3 No number tween, ever

A number appears at its final served value on the first frame in which it is drawn. It may arrive **inside** an element that fades or
slides as a whole (the KPI tile, the receipt), never by changing its own digits. Banned everywhere, marketing and app, lab and
production: count-up, roll (`@number-flow/react`), scramble, ticker, `gsap` `snap`/`textContent`/`innerText` tweens, `requestAnimationFrame`
loops that write a number into the DOM, and a "live" figure that changes without a served response (the counters on Stripe's and
Ramp's home pages, `RESEARCH.md` section 1). Reason: the browser must not compute a number, and a rolling digit shows values the server
never served (DESIGN.md invariant 1).

Enforcement in the full build: `app/lib/motion.test.ts` already bans `snap`, `textContent`, `innerText`, `countUp` in motion files; add (red
first) a source scan that fails on any import of `@number-flow/react` and on any `setInterval` or `requestAnimationFrame` callback that
assigns to `textContent`, `innerText` or a React state that is rendered as a figure. Production does not import `Figure.tsx` today
(`RESEARCH.md` section 4); the full build deletes `Figure.tsx`, its test, the lab's `Counter.tsx` and the `@number-flow/react` dependency.

### 3.4 Three marketing motion models (one per direction, all inside 3.2)

- **A "printing":** lines and receipts feed in from below like paper from a printer (mask reveal, 24 px rise); the transition into the
  next section is a torn-edge strip that slides up (`clip-path` on the strip).
- **B "depth":** the product window rises and settles as the page scrolls (a pinned window whose tab swaps between three audit views,
  one scrubbed `opacity` per tab); sections cross-fade.
- **C "type":** giant type rises through masks (SplitText lines) and the ground inverts from ink to paper through a scrubbed
  `clip-path` circle or edge as the next section arrives.

## 4. Libraries

Each has a reason, a version and a licence. Versions are the installed ones (`frontend/package.json`, `node_modules/*/package.json`,
read 2026-12-17); docs were read through Context7 the same day.

| Library | Version | Licence | Where, and why |
|---|---|---|---|
| `gsap` (core, ScrollTrigger, SplitText) | 3.15.1 | **Webflow "Standard No Charge" GSAP licence** (https://gsap.com/standard-license); **not MIT, not OSI open source** | marketing pages only, by dynamic import after first paint. Reason: the only tool that gives masked line reveals (SplitText) and scrubbed sections (ScrollTrigger) with the control the marketing motion models need. Terms as read on 2026-11-20 and recorded in `THIRD_PARTY_LICENSES.md`: free for commercial use including all plugins; no attribution needed; Webflow may revise the terms (not to degrade functionality) and may terminate the licence for non-compliance; a Prohibited Use is use inside tools that let users build visual animations without code competing with Webflow (FillScore is not one). Risk accepted in the existing record; the escape route is that the app does not depend on GSAP at all |
| `@gsap/react` | 2.1.2 | "SEE LICENSE AT https://gsap.com/standard-license" (the same licence) | `useGSAP` in marketing client components: scoped cleanup (`gsap.context`), `contextSafe` for handlers. Docs read: cleanup is automatic when the scope unmounts |
| `lenis` | 1.3.29 | MIT (package field) | marketing only, by dynamic import. **Does it work with the Next 16 App Router? Yes, shown by running, not only by its docs:** it already runs on the production landing page under Next 16.4.6 (`LandingMotion.tsx`, loaded by `import('lenis')`, driven by GSAP's ticker, `ScrollTrigger.update` on its scroll event, destroyed on unmount), and the end-to-end suite that loads that page passes (161 of 161 on 2026-12-17). Its React docs show the same wiring with `'use client'` and `ReactLenis` (`autoRaf: false`, `gsap.ticker.add`, `lagSmoothing(0)`); they say nothing specific about Next versions, so the claim rests on our running build. Rules from its docs: `anchors: true` so in-page links work; `data-lenis-prevent` on inner scrollers; `allowNestedScroll: 'smooth'` is not used; destroy on route change |
| React `<ViewTransition>` and `next/link` `transitionTypes` | React 19.3.1, Next 16.4.6 (built in; both present, checked in `node_modules`) | MIT | route transitions in both app and marketing, no dependency. Docs: no config flag is needed in Next 16 (`experimental.viewTransition` was removed in 16.3.0); needs Chromium 125+ or recent Safari or Firefox; in other browsers the page works and does not animate; browser Back and Forward do not animate. The browser draws the old page as an image, so the DOM never holds two pages (the 0.1 rule) |
| shadcn/ui pattern over `radix-ui` | `radix-ui` 1.8.1, `cmdk` 1.1.1, `vaul` 1.1.2, `sonner` 2.0.8, `class-variance-authority`, `lucide-react` 1.86.0 | MIT (shadcn components are copied code, MIT; Radix MIT; lucide ISC) | all app components: dialogs, popovers, menus, tabs, command menu, drawers, toasts. Already the set in use; v6 restyles tokens, adds no component library |
| `motion` | 14.14.0 | MIT | already used by `AgentCouncil.tsx` only (status text fade, honours `useReducedMotion`). Kept as is; no new use. If the full build moves that fade to CSS, the dependency can be removed |
| `recharts` | 3.11.3 | MIT | charts, loaded by the pages that draw them (v5 decision D4); unchanged |
| `next-themes` | 0.4.6 | MIT | Light, Dark, System; unchanged |
| Instrument Serif (font, direction A only) | OFL 1.1 file from `google/fonts` | SIL OFL 1.1 | only if A is chosen; self-hosted through `next/font/local`, Latin subset, 400 and 400 italic |
| **One more component source: none proposed.** | | | The order allows at most one of Magic UI, Aceternity or 21st.dev, marketing only. None is needed: every effect in 3.2 is GSAP or CSS. If Deepanshu wants one, **Magic UI** is the candidate: repository licence MIT (`magicuidesign/magicui` `LICENSE.md`, "Copyright (c) Magic UI", read 2026-12-17), components are copied source, each file must be checked for the licence header and its use of `motion`. Banned from it by 3.3: number-ticker, any counter or "animated number" component |

**Removed or retired in the full build:** `@number-flow/react` 0.6.2 and `Figure.tsx` (3.3). **Not used:** ScrollSmoother (banned by
`motion.test.ts`), any WebGL or three.js hero, any autoplay video.

`THIRD_PARTY_LICENSES.md` gets rows for `lenis`, `motion` and `@number-flow/react` (in use, not yet recorded) and for Instrument Serif
(proposed) in the same commit as this spec.

## 5. Interaction and UX rules

### 5.1 Nielsen's ten heuristics, mapped to FillScore screens

| # | Heuristic | Where it bites in FillScore | Rule in v6 |
|---|---|---|---|
| 1 | Visibility of system status | landing demo cards, Sync, AI review, Ask, report download | every wait shows its state in words within 200 ms and has an end (5.3); the provenance banner on every app page; "as of" time on every figure group |
| 2 | Match between system and real world | trader vocabulary: "orders", "fills", "cost against the quote", "public trades" | words from `DESIGN.md` section 5 ("public trades", not "prints"); bps glossed once per page; money as `$52.08` |
| 3 | User control and freedom | Connect key, saved views, report, delete account, period picker | every dialog closes on Esc and by a visible button; destructive actions name what is deleted and need a typed confirmation; a refused key returns a receipt with corrections, not a dead end |
| 4 | Consistency and standards | all 12 app screens, marketing | one component per job (`ui/blocks.tsx`), one date and number format (`ui/format.ts`), one primary action per screen, links underlined in running text |
| 5 | Error prevention | Connect (key rights), check-an-export upload, period range | validation before submit with the rule in words; a key with trade or withdraw rights is rejected before storage (CLAUDE.md rule 3); disabled-until-ready states say why |
| 6 | Recognition rather than recall | Orders and Fills filters, saved views, command menu | filters shown as chips that name their value; recent accounts and views listed; ⌘K lists every screen by name |
| 7 | Flexibility and efficiency | power users on Orders and Fills | keyboard paths (5.4), saved views, ⌘K, `?` shortcut sheet, URL-held state (nuqs) so a view is a link |
| 8 | Aesthetic and minimalist design | Home, Costs | one chart, one strip, two ranked tables (P7); no decorative image on an app page |
| 9 | Help users recognise, diagnose, recover from errors | demo load failure, sync paused (Binance 418), insufficient data | an error states cause, consequence and the next action (copy rule 7); a 418 pause shows the seconds left |
| 10 | Help and documentation | methodology, docs, "how it reads" | each card has an info popover and a source line; `/methodology` is generated from the metric registry; Ask the method answers from the documents word for word |

### 5.2 Targets, focus, keyboard, contrast

- **Tap and click targets at least 44 x 44 px** at widths under 1024 (and for every standalone control at any width); inline links in
  running text are exempt (WCAG 2.5.8 gives 24 px as the minimum; v6 holds 44 for controls). Measured by `audit5.ts` (588 under 44 at
  the v5 audit baseline, 2026-11-23; not re-measured in this order; the full build's gate is 0).
- **Focus is always visible:** 2 px ring plus 2 px offset in `focus` (at least 3:1 on every ground, table above), never removed with
  `outline: none` unless replaced, and never hidden behind a sticky header (WCAG 2.2, 2.4.11: scroll-padding equals the header height).
- **Keyboard paths:** Tab order follows reading order; Esc closes any overlay and returns focus to its trigger; arrow keys move within
  tabs, menus and the command list (Radix does this); ⌘K opens the command menu; `?` opens a shortcut sheet; tables are reachable and
  rows with an action have a keyboard route to it. A skip link ("Skip to content") is the first stop on every page.
- **Reduced motion, forced colours and zoom:** every effect has the form in 3.2; layouts hold at 200 percent zoom and 320 px width
  without horizontal scroll; text resizing to 200 percent loses nothing.

### 5.3 Loading, with a time limit and a real fallback

A rule for every fetch the visitor waits on: **an immediate skeleton with the final layout (no layout shift), words at 3 s, a saved
copy or an honest "not loaded" at 8 s, and an end.** No state is allowed to read "LOADING" for more than 3 s, and none runs forever.

| Time | State | What the visitor sees |
|---|---|---|
| 0 to 0.2 s | none | the layout is already there (fixed-height skeleton block) |
| 0.2 to 3 s | `loading` | a static skeleton; text "Reading the audit." (a sentence, not a bare "LOADING"); the link to the full audit works |
| 3 to 8 s | `waking` | "The server is starting (free tier, up to a minute). Figures appear when it answers." plus, for the demo cards, nothing else changes |
| at 8 s | `saved-copy` | the **saved copy** appears, labelled "Stored copy of <date>. Live figures have not arrived yet." (the word "saved" is banned in app copy by the advice scan, which reads it as savings language) with a Retry button; the request keeps running |
| live answer arrives (any time) | `live` | the card replaces the skeleton or saved copy with the live figures as a whole (no digit animation); the label disappears |
| third attempt failed or timed out (25 s per attempt) | `not-loaded` | with a saved copy: "Stored copy of <date>. Live figures could not be loaded." and Retry; without one: "Not loaded: the service did not answer." and Retry |

**The landing demo cards (today: `DemoCards.tsx` prints "LOADING" until all fetches end, with no time limit and no fallback while
Render wakes). The fix, designed:**
1. **Wake early.** Render's free service sleeps when idle and takes about a minute to wake (`docs/FREE_HOSTING.md`,
   `docs/FIRST_REAL_USER.md`). The landing page sends one cheap request to the API's existing `GET /health` route on mount (read-only)
   so the server starts while the visitor reads the hero.
2. **Per-card state machine** as the table above, one card independent of the others; each attempt has an `AbortController` timeout of
   25 s, with at most 3 attempts, then it stops at `not-loaded`. (The first draft said 10 s per attempt; the prototype measured
   Render's free service taking 27.6 s to answer `/health` from asleep on 2026-12-17, so 10 s would abort the wake it is waiting for.
   25 s is one wake; the next attempt then meets a running service. Implemented and tested in `design-lab/v6/loadMachine.ts`.)
3. **Saved copy that is real.** A committed JSON snapshot of the three demo cards' served answers (grade letter, score, scoring
   version, total cost, bps), taken once from the read-only public GET routes with its date and source recorded, and **checked by a
   test against the locked grades** (`demo-disciplined` 95.88542572161496 A, `demo-moderate` 84.80888516669383 B, `demo-aggressive`
   60.67469266790485 C for v1; and the v2.3.0 grades listed in `docs/HANDOFF.md` for the grade the cards print). It is a measured
   value with a date, not a made-up one (CLAUDE.md rule 6), and it is always labelled as saved. It is never shown without the label.
4. **No layout shift:** the card's skeleton, saved copy and live state share one box height.
5. **Tests (red first):** with the API held at 3.5 s the "server is starting" text is visible; held at 9 s the saved copy and its label
   are visible; an answer at 12 s replaces the saved copy and removes the label; a refused fetch ends at `not-loaded` with a working
   Retry and a working link; with the API never answering, the page never shows the word "LOADING" after 3 s.

The same state machine serves the app's Home, Costs, Orders and Fills first loads, with their own fallbacks: the app has no saved
copy, so at 8 s it shows the not-loaded state with Retry and the cause.

### 5.4 Empty, error and "insufficient data" states

| State | When | Content |
|---|---|---|
| Empty | the account has no orders in the period | what is empty, why in one sentence, one action ("Connect a read-only key" or "Open a demo audit") |
| Error | a request failed | cause, consequence, action; no stack text; a code only in a "details" disclosure |
| Insufficient data | fewer than the minimum measured orders, or a print missing within 5 s | the words "insufficient data", the **reason** ("no public trade within 5 s before the fill"), the count needed; dashed outline and an icon; never a number |
| Not computed | a measure the service has not computed | the words "not computed" and the reason; distinct from insufficient (v5 `ValueState`) |
| Demo | `demo-*` account | the provenance banner on every page; mutating controls absent or disabled with the reason ("Demo accounts are read-only") |

### 5.5 Route transitions never leave two copies of a page in the DOM

Learned in Phase 0.1 (the hidden second copy came from React outlining a finished Suspense boundary, `docs/research/LOG.md` AU). Rules:
1. **No `AnimatePresence` or `exit` animation around a route's children.** A library that keeps the old route mounted while the new one
   enters puts two copies of the page in the DOM, and every locator, screen reader and test then sees both.
2. **The only route-transition mechanism is `<ViewTransition>`** (4). The browser snapshots the old page as an image; the DOM holds one.
3. **No `<Suspense>` boundary around a page's main content** inside the app shell (the Fizz outlining bug); boundaries only around
   genuinely deferred secondary regions, each with `fallback={null}` or a fixed-height skeleton.
4. **Responsive variants are CSS, not two components.** A desktop and a mobile copy of the same region are never both rendered
   (`hidden md:block` on a duplicate is forbidden for anything a test or a reader could address).
5. **Interactive only when hydrated:** the app frame stays a disabled fieldset until hydration (Phase 0.1) so a click is never lost.
6. Tests that stay: `e2e/single-copy.spec.ts` and `e2e/before-ready.spec.ts` run on every redesigned route; the full build adds a
   test that a navigation with `<ViewTransition>` leaves exactly one `main` in the DOM at every step.

## 6. Budgets

| Budget | Value | Basis |
|---|---|---|
| Landing LCP | at most **2.5 s**, throttled mobile profile (Lighthouse 12.8.2 mobile defaults: simulated slow 4G, 4x CPU slowdown; median of 3) | target; last recorded LCP missed it (2.87 to 4.10 s, `docs/SRS.md` 9.1, 2026-11-26); each direction's prototype measures its own in D3 |
| Landing CLS | at most **0.05**, same profile | target |
| Landing INP / TBT | TBT at most 200 ms, same profile | target (TBT stands in for INP in a lab run) |
| Marketing First Load JS (gzip) | `/` at most **260 kB**; other marketing pages at most 250 kB; GSAP, ScrollTrigger, SplitText and Lenis are **not** in First Load JS (dynamic import after first paint) | measured today: `/` 243.1, `/methodology` 242.7, `/how-it-works` 246.4, `/demo` 243.8, `/evals` 233.1 kB (`frontend/scripts/first-load-js.mjs`, 2026-12-17) |
| App First Load JS (gzip) | **no higher than today:** Home `/app/(shell)` at most **320.5 kB** (320.6 in the order, 320.5 measured 2026-12-17), Fills at most 303.5 kB | measured |
| Fonts | at most 3 files per page, display face at most 60 kB, UI face 35.8 kB | the Latin subset recipe in `FONT_SUBSET.md` |
| Images | none on app pages; marketing images AVIF or WebP with width and height set; no autoplay video; no canvas hero | P10 |
| Layout | every async block has a reserved box; no web-font swap above 0.02 CLS | CLS budget |

A budget missed in a prototype is reported as missed, with the number. The full build adds the LCP and CLS run to the milestone checks
(the throttled profile is scripted; `e2e-shots/lighthouse5.mjs` already runs the same profile).

## 7. Page and component inventory, and build order

Public routes (from `frontend/app`, 2026-12-17) and app screens, what changes, and in which build step. Steps are ordered so each can
ship alone and the app never has two design systems on one page.

| Step | Scope | Changes |
|---|---|---|
| **S1 Foundation** | `ui/tokens.css`, `ui/contrast.test.ts`, `app/fonts.ts`, `motion` tokens as CSS variables, `app/lib/motion.ts`, `motion.test.ts` | direction's tokens and type scale; add the new number-tween scan (3.3); delete `Figure.tsx`, `Counter.tsx`, `@number-flow/react` and the v3 lab pages that use them; `THIRD_PARTY_LICENSES.md`; budgets script gains LCP/CLS |
| **S2 Shell** | `components/appshell/*` (sidebar, page header, phone bars, banner), `components/shell/*`, `SiteFooter`, nav | restyle only (no IA change, v5 stands); skip link; focus ring; 44 px targets; `<ViewTransition>` between app routes |
| **S3 Core components** | `ui/blocks.tsx` (KPI tile, card, source line), `ValueState`, `GradeStamp`, `GradeChip`, chart wrappers, table, empty/error states, popovers | v6 look; one component per job; the state table of 5.4 |
| **S4 Landing `/`** | hero, demo cards, "how it reads", sections, footer; `LandingMotion` | the chosen direction's hero and motion; the loading and saved-copy fix of 5.3 for `DemoCards`; budgets |
| **S5 Marketing pages** | `/how-it-works`, `/methodology`, `/evals`, `/demo`, `/verify`, `/changelog`, `/status`, `/privacy`, `/terms`, `/share/[userId]` | tokens and type; reading column; no new motion except the reveal; `/evals` tables keep their tests |
| **S6 Docs** | `/docs`, `/docs/{quickstart,api,webhooks,mcp,package}` | reading column 760 px, "On this page" rail, copy-as-Markdown; `/docs/api` keeps its dynamic Scalar import |
| **S7 App screens** | Home (`/app`), Costs, Orders, Fills, Flagged, Comparisons, AI review, Reports, Check an export, Settings, Connect | tokens; Home gets the one-chart, one-strip, two-tables composition (P7); every screen gets the loading and state rules; no screen changes its data or its figures |
| **S8 Auth** | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` | tokens, form states, 44 px targets |
| **S9 Verify and ship** | all | full e2e (both viewports), `audit5.ts` (0 under 12 px, 0 under 44 px targets), axe, Lighthouse mobile (LCP, CLS), First Load JS, gitleaks, the guard table |

Components that exist and change (names as in the tree on 2026-12-17): `components/appshell/` (`AppFrame`, `AppScope`, `ProvenanceBanner`,
`PeriodPicker`, `PhoneMoreSheet`, `SettingsShell`), `ui/blocks.tsx` (KPI tile, card), `dashboard/KpiTiles`, `ui/` (`DataTable`, `EmptyState`,
`Banner`, `Panel`, `Tabs`, `Segmented`, `Toast`, `ConfirmDialog`, `Field`, `Button`, `ChartFrame`, `ValueState`, `GradeStamp`, `GradeChip`,
`GradeBadge`, `ProvenanceChip`), `dashboard/OrderReplay` (the receipt), `components/marketing/` (`DemoCards`, `HowItReads`, `LandingMotion`),
`components/SavedViews`, the command menu, charts.
New: skip link, shortcut sheet (`?`), `SavedCopyLabel`, the shared `useFetchState` hook for the state machine in 5.3, and the
transition wrapper around route content.

## 8. Open decisions for Deepanshu (carried to the final report)

1. **Which direction** (A "Ledger", B "Instrument" or C "Plate"), or a named mix (for example B's app and A's landing).
2. **Delete `Figure.tsx`, `Counter.tsx` and `@number-flow/react`** and the v3 lab pages that import them (production does not use them).
3. **Body size in the app:** v6 sets running text at 16 px and keeps 14 px for table cells and controls; v5 set the app at 14. Confirm.
4. **Saved copy on the landing demo cards:** a committed snapshot of the three demos' served answers, always labelled with its date.
   It is real data, but it is data stored in the repository; confirm that this is acceptable under "no fabricated data".
5. **Second component source:** none proposed. Say if you want Magic UI anyway.
6. **A new font file (Instrument Serif, direction A only)** is a new dependency under CLAUDE.md rule 8 (free tier first): OFL, no cost,
   but it needs your approval to add.
7. **Marketing ground:** keep the paper tone (A and C) or move to a white ground with the paper only in the objects (B).
