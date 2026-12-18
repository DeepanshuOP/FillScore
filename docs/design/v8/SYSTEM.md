# Design v8 system

Built 2026-12-19 from `REFERENCE.md`. Code: `frontend/app/ui/v8/` (stylesheet `v8.css`, token list `tokens.ts`, components). Live page:
`/design-lab/v8/system` (dev only, 404 in production). Nothing here is wired into a production page yet; Phase 2 and 3 in `PAGES.md` do that
after Deepanshu's review.

## Rules

1. **Scoped.** Every rule in `v8.css` starts with `[data-v8]` or a `.v8-` class (`tokens.test.ts` enforces it). A page wears the system by
   wrapping itself in `<div data-v8>`. The one global effect: `body:has([data-v8])::before` switches off the older paper grain.
2. **White and one grey.** Page and card are white, the stage is one light grey, ink is near-black. Colour comes only from the product's
   own marks: buyer-initiated blue, seller-initiated orange. No accent colour, no gradient, no glow.
3. **Nested rounding.** plate 28, card 22, stage and tray 18, working UI 14, controls 10 (`tokens.test.ts`: at least 4 px between nested levels).
4. **One large shadow**, under the app window. Everything else is a 1 px hairline.
5. **44 px tap size.** Every `.v8-btn`, `.v8-tab`, `.v8-navlink` and `.v8-iconbtn` has `min-height: var(--v8-hit)` (44 px). This is larger than
   cal.com's 36 px nav controls on purpose (WCAG 2.2 AA asks for 24; the order asks for 44).
6. **Numbers.** Geist Mono with tabular figures. No number is animated, counted up or rolled. A figure is a served string.
7. **Motion.** 100 to 200 ms for state, 600 ms for text going from grey to ink, 700 ms for the inspector zoom. `prefers-reduced-motion: reduce`
   sets every duration to 0.01 ms, turns the scroll-linked text off (it shows finished) and switches tabs instantly.
8. **Past tense, no advice,** as everywhere (`CLAUDE.md`).

## Tokens (all in `tokens.ts`; the system page prints them)

- **Colour**, light / dark: page `#FFFFFF` / `#0C0C0D`; card `#FFFFFF` / `#131315`; stage `#F3F4F6` / `#1A1A1D`; ink `#242424` / `#F4F4F5`;
  muted `#5F6570` / `#A1A1AA` (text, 4.5:1 on page, card and stage); faint `#767B86` / `#8A8A93` (large text only, 3:1); hairline `#E5E7EB` /
  `#2A2A2E`; edge `#737985` / `#6B6B75` (control borders, 3:1); focus `#2563EB` / `#7DB0FF`; buy `#1F5FD6` / `#78AEFF`; sell `#B8530A` /
  `#FF9F5A`; ok, warn. Contrast is tested in both themes (`tokens.test.ts`).
- **Radius** 7, 10, 12, 14, 12 (window), 16, 18, 22, 28 px. **Spacing** 4, 8, 12, 16, 24, 32, 56, 96, 128; tap size 44.
- **Type.** Display (Cal Sans 700, 80/86 px at 1440 and 42/45 px at 390, -0.01 em), h2 (56 and 34 px), h3 (17 px), lead (20 and 17 px, Geist 500),
  body 16, small 14, caption 12 (the floor), figure 13 (Geist Mono).
- **Motion.** instant 100, fast 150, base 200, reveal 600, zoom 700 ms; ease-out `cubic-bezier(.22,1,.36,1)`, ease-expo `(.19,1,.22,1)`, in-out `(.4,0,.2,1)`.

## Fonts and licences

| Face | Use | Source and licence | File |
|---|---|---|---|
| **Cal Sans** 2.1.1 | display, headings | official repository `github.com/calcom/sans`, npm `cal-sans`; **SIL OFL 1.1**, "free for commercial and personal use" (README); the OFL header names no Reserved Font Name | `app/fonts/calsans-display-latin.woff2`, 31.5 kB (from 290 kB: axes pinned, Latin cut); licence `CALSANS-OFL.txt` |
| **Geist** (Sans) | body | Vercel, SIL OFL 1.1, already in production | `geist-sans-latin.woff2` |
| **Geist Mono** | numbers | same release, SIL OFL 1.1 | `geist-mono-latin.woff2`, 22.5 kB |

Cal Sans is allowed by its licence for commercial web use, so no alternative display face is proposed. The question for Deepanshu is
taste, not licence: Cal Sans is the face of the site this language comes from, so a reader may see the likeness. An OFL alternative with a
similar geometric look is Plus Jakarta Sans or Manrope; swapping is one line in `fonts.ts`.

## Components (`frontend/app/ui/v8/`)

| Component | What it is | Tested in |
|---|---|---|
| `NavTray` | floating grey tray; wordmark, links, text link, dark pill; menu sheet under 900 px, Escape closes | `surfaces.test.tsx` |
| `Button` | primary, secondary, ghost; sm 44, md 48, lg 56 (64 from 640 px); link when it has an `href` | `controls.test.tsx` |
| `PillBadge` | bordered pill with an optional label chip | `controls.test.tsx` |
| `Card` | white outer card, grey stage with a small working UI, bold title, one sentence | `surfaces.test.tsx` |
| `AppWindow` | browser chrome around live content, the one big shadow | `surfaces.test.tsx` |
| `SegmentedTabs` | tabs with a sliding indicator; arrows, Home, End; first paint without script already right | `controls.test.tsx` |
| `CodeCard` | tabs, code, copy button with a spoken status | `controls.test.tsx` |
| `ProofStrip` | verifiable facts as links (replaces a logo row) | `surfaces.test.tsx` |
| `InlineChip` | a live object set in a headline at x-height; a graphic chip is an image with a label | `surfaces.test.tsx` |
| `TextReveal` | grey to ink by scroll, colour only; finished on the server and under reduced motion | `reveal.test.tsx` |
| `ViewToggle` | UI or API: the same object as a screen or as its exact JSON | `controls.test.tsx` |
| `AppShell` | grey sidebar and top bar, one white content area, skip link, one `<main>` | `surfaces.test.tsx` |

Libraries added: none. (`lucide-react` was already a dependency.) Tests render with `react-dom` and `act`, as the repo's other tests do.
