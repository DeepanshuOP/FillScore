# Design v8 and v9: references

## Who owns which surface (design v9, 2026-12-23)

One reference per surface, from the guide in Deepanshu's order of 2026-12-23. Do not mix a second one in. Patterns only, never assets, copy
or code. The secondary sites of the guide were not measured: only cal.com was captured (below). The others are named for their known patterns.

| Surface | Owner | What is taken | Where |
|---|---|---|---|
| Public shell and hero | cal.com | the tray, dark and white buttons, the hero window, chips inside the headline | `ui/v8/v8.css`, `MarketingNav`, `SiteFooter` |
| Home sections | attio.com | structural hairlines; working pieces of the product as proof | `components/home/`, `.s-*` in `ui/v8/site.css` |
| App pages, figures, charts | mercury.com | title above the figure, currency symbol lighter than the digits, calm charts | `ui/blocks.tsx`, `ui/appshell.css` |
| Tables, filters, receipts | stripe.com, with linear.app for keys | tabular ledger, colour for state only, detail beside its list, arrow keys between rows, one-colour state pills | `OrdersView`, `TradesLedger`, `RulesView`, `lib/rowKeys.ts` |
| Docs, API, MCP | mintlify.com | three columns, tabbed code card, copy as Markdown, `llms.txt` | `app/docs/` |

The report check (`/verify`) uses the shared grammar with a step timeline. The rest of this file is the measurement record of design v8.

# Reference measurements (a public SaaS home page, captured 2026-12-18)

Deepanshu rejected the v7 storyboard because it read like a research paper. The order of 2026-12-19 asks for the whole product to use the
design language of cal.com, with FillScore's real-data zoom as the live product inside the hero. This file records what was measured on
cal.com's home page and the patterns found. It is a record of observed values and structure, written in my own words. **FillScore uses the
language (proportions, tray, pills, stage-in-card, type scale), never the assets:** no logo, no copy, no image, no copied code or CSS.
The screenshots stay in `.work/design-v8/ref/` (gitignored, never committed).

## How it was captured

`.work/design-v8/capture.mjs` and `measure.mjs` (Playwright 1.65, Chromium headless, `reducedMotion: no-preference`). Home page at
1440 x 900 and 390 x 844 (touch, mobile). Files in `.work/design-v8/ref/`: `home-1440-viewport.png`, `home-1440-full.png` (18,221 px
tall), `home-390-full.png` (22,930 px), `section-{1440,390}-NN.png` (15 sections each), `outline-*.json`, `measure.json`, `measure2.json`.
Values are `getComputedStyle` of the rendered elements, light theme. Where a value is a transparency over white the solid equivalent is
given. The page can change; these are the values on 2026-12-18.

## Measured values (1440 wide unless marked 390)

| Item | Measured |
|---|---|
| Page background | `#FFFFFF`. Body ink `#242424`. |
| Page container | max width 1320 px, 60 px side margin at 1440, 14 px inner padding, so content is 1292 px wide. |
| Section spacing | 128 px above and below each section; hero 168 px above and 96 px below. Between the headline and its content about 56 px. Between cards 16 px. |
| Nav tray | 1320 x 64 px at 8 px from the top, radius **18 px**, fill `#F4F4F4` at 72% (about `#F7F7F7` over white), no border, no shadow, 14 px inner padding, blurred backdrop. |
| Nav link | 14 px, weight 500, line 21 px, ink `#242424`, 36 px tall hit box. |
| Nav primary button | 107 x 36, fill `#242424`, white text 14 px / 500, radius **12 px**, 1 px border of its own colour, shadow `inset 0 1px 0 rgba(255,255,255,.16)` and `0 1px 2px rgba(0,0,0,.05)`. |
| Pill badge | a small bordered pill, 32 px tall, containing a grey label chip ("NEW") and one line of 14 px text; hairline `#E5E7EB`. |
| Display headline | **80 px / 86.4 px line (1.08), weight 700, letter spacing -0.8 px (-0.01 em)**, centred, max width 980 px, ink `#242424`. At 390: 42 px / 45.4 px, -0.42 px. |
| Inline pieces in the headline | each is a rounded box the height of the lowercase letters (0.86 em, 68.8 px at 80 px), radius **16 px**, fill `#F3F4F6`, hairline drawn as `inset 0 0 0 1px #E5E7EB`. Inside one: a white inner field (radius 6.8 px) with a green dot (`#22C55E`, 0.5 em). Text inside is set in em of the headline (0.19 em). |
| Subline | 20 px / 28 px, weight 500, muted `#6A6E78`, centred. At 390: 17 px / 23.8 px. |
| Hero buttons | 312 x 64 px (346 x 56 at 390), radius **14 px**, label 20 px / 500 (18 px at 390). Primary: fill `#242424`, white text, 1 px border of its own colour, the same inset highlight and 1 px shadow. Secondary: white, 1 px `#E5E7EB` border, ink text, `0 1px 2px rgba(0,0,0,.05)`. 16 px gap. |
| Line under the buttons | 14 px / 21 px, weight 400, `#676B75`, centred, one inline code-like chip with a copy icon. |
| Hero frame | a 1292 x 614 px box, radius **16 px**, fill `#F3F4F6`, holding a picture. The app window inside it: 933 x 440 px, radius 12 px, shadow `0 0 0 .5px rgba(0,0,0,.16), 0 1px 2px rgba(0,0,0,.06), 0 24px 64px -8px rgba(15,30,50,.32)`; a 46 px chrome row on top, white content below. |
| Section headline (h2) | **56 px / 58.8 px (1.05), weight 700, -0.56 px**, left aligned, ink. At 390: 34 px / 35.7 px, -0.34 px. |
| Section lead | 24 px / 32.4 px, weight 500, `#858993`. |
| Card title (h3) | 17 px / 22.1 px, weight 700, -0.17 px. Card sentence 14 px / 21 px, `#374151`. |
| Big plate (tabbed window, hub) | radius **28 px**, fill `#F3F4F6` (or ink at 4.5% over white), padding 24 to 40 px, a window or diagram centred inside. |
| Bento outer card | 420 or 856 px wide by 368 px tall (2-column rows alternate wide and narrow), fill `#FFFFFF`, radius **22 px**, 8 px padding, hairline. |
| Bento inner stage | 404 or 840 x 248 px, fill `#F3F4F6`, radius **18 px**, holding a small white working UI (radius 14 px, hairline `#E5E7EB`). Under it: title 17 px bold and one sentence 14 px, with 12 to 16 px padding. |
| Tab group | pill rail 44 px tall, radius 14 px, fill ink at 5%, 4 px padding. Active tab: 36 px, radius 10 px, white, ring `rgba(15,35,75,.07)` + `0 1px 2px rgba(15,35,75,.04)`, ink text; inactive: no fill, `#5F6570`. Label 14 px / 500, 16 px side padding. |
| Code card tabs | 32 px tall, radius 10 px, 13 px / 500 labels, a copy button at the right end. |
| Step list | three rows; the active one is a white card with a 1 px ink-grey border and a thin progress line; the others are grey rounded rows (`#F3F4F6`) with muted text. |
| FAQ rows | grey (`#F3F4F6`) rows, radius 22 px, a chevron at the right; one row styled as the "ask" row. |
| Footer | full-bleed `#111111`, link text white at 60%, 14 px / 21 px, link columns, then a giant wordmark. |
| Colours that appear most | fills `#FFFFFF`, `#F3F4F6`, `#242424`, `#DEE1E6`, `#E5E7EB`; text `#242424`, `#5F6570`, `#6A6E78`, `#374151`, `#858993`; hairline `#E5E7EB` (36 uses), `#DEE1E6`. Green `#22C55E` only as a status dot. Everything else is grey: the page uses no accent colour. |
| Radii in use | 6.8, 10, 12, 14, 16, 18, 22, 28 px. The rule: the smaller the object, the smaller the radius; a container is always about 8 px rounder than what it holds. |
| Motion | hover and colour changes 100 to 150 ms; reveals 500 to 600 ms with `cubic-bezier(.19,1,.22,1)` (out-expo) on `opacity` and `transform` (a 24 px rise); a 200 ms `cubic-bezier(.22,1,.36,1)` for menus. |
| Display font | "Cal Sans" (variable, weight axis, set at 700 for headings and at 500 for buttons and UI). |

## Patterns, in my own words

1. **Everything is white or one light grey.** Colour comes only from the product pictures. Borders are 1 px hairlines; depth comes from
   one soft large shadow under the app window and nowhere else.
2. **Nested rounding.** Frame 28, card 22, stage 18, working UI 14, controls 10 to 12. Padding between nested layers is 8 px, so the
   rounding looks concentric.
3. **The nav is a floating grey tray**, not a bar: logo left, links centre, a text link and a dark pill button right.
4. **The hero headline carries live objects inline** between words (a photo, a time chip, a clock). They are the height of the x-height
   letters, so the sentence still reads as one line of type.
5. **One dark button and one white button**, both large; a quiet line of small text under them.
6. **The product sits directly under the hero** in a large rounded frame, as a real app window with browser chrome, and it is clickable.
7. **A logo row**, then **problem to solution**: a big headline, a three-step list (active step white, others grey), a live UI on the right.
8. **Tabs that change a pinned window** (Web app / Desktop / Slack): the window stays, its content changes.
9. **Bento of cards:** white outer card, grey stage, small white UI, bold title, one sentence.
10. **Agents section:** a prompt or MCP snippet in a tabbed code card with a copy button, beside an AI chat panel.
11. **Quiet motion:** text that goes from grey to ink as it scrolls in, soft fades, nothing that flies.
12. **Dark footer** with link columns and a giant wordmark.
13. **Copy is short, plain and concrete.**
14. Also seen elsewhere (named in the order): a product card that switches between its screen and its API object (UI | API); a
    Human | Agent toggle that shows a page as plain markdown for AI agents.

## What differs on purpose in FillScore (decided here, built in steps 2 to 4)

- **No Cal Sans files from the cal.com site.** The display face is Cal Sans only if its licence allows it; see `SYSTEM.md` section on
  fonts. The official repository (github.com/calcom/sans, npm `cal-sans` 2.1.1) is SIL Open Font License 1.1, "free for commercial and
  personal use". The file used is cut from that package, not taken from cal.com's site.
- **The hero object is FillScore's own:** a real-data Trade Inspector, not a booking page.
- **The logo row becomes a proof strip** of verifiable facts with links, because there are no customers to name.
- **Numbers come from stored or served data**; there is no count-up anywhere.
- **Light and dark** both ship (cal.com's measured page is light only); dark values are in `SYSTEM.md`.
