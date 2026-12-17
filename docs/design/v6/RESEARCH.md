# Design v6, D1: research (2026-12-17)

Orders of 2026-12-18, Phase D1. This file records what 33 public pages showed, what FillScore takes from each, what it leaves, and
why. It ends with ten principles for FillScore's own design language. Nothing here changes a production page.

## 0. Method and its limits

- **What I looked at.** Public pages only, no sign-in, no form posts. Each page was opened with Playwright (Chromium) at 1440 x 900
  and at 390 x 844 (touch, device scale 2), left to settle for about two seconds, captured as a first screen, then scrolled through
  once and captured as a tall page (at most 7,000 px). The capture script was a scratch file outside the repository (it only drives a browser against third-party pages). Date of every capture: 2026-12-17.
- **Where the images are.** `.work/design-refs/` (gitignored): `saas/` (10 sites), `gal-ui/` (7 galleries, 6 product-UI and docs
  pages, 3 finance sites), `gal-picks/` (13 gallery candidates, of which 10 were chosen). Only links, dates and my notes are committed
  here. No third-party image or code is in the repository. Deepanshu had put no images of his own in `.work/design-refs/` before this
  run (the folder did not exist); if he adds some, they go in `.work/design-refs/mine/` and get a section here.
- **What stills cannot show.** I judged motion only where it was visible in the capture itself (a typing prompt, a ticking figure, a
  video or canvas hero). I did not record video of third-party sites, so "the easing is X" is never claimed for them. Library names are
  not inferred from page globals (a first scan found almost none, which proves nothing about minified bundles).
- **App dashboards are behind sign-in.** Linear's, Vercel's, Mercury's and PostHog's real dashboards were not seen. For product UI I
  used what each company publishes: the marketing pages' product shots, docs pages with dashboard screenshots, and Plausible's
  public demo dashboard image on its home page. A finding about "their dashboard" below means that published picture, nothing more.
- **Blocked or thin captures, recorded.** Land-book answered a Cloudflare challenge at 1440 (HTTP 403, so no 1440 capture; the 390
  capture loaded). `secure-the-unknown.cyera.com` answered "Your browser is not supported" to headless Chromium. `continuance.ai`
  was still on its loading screen after the settle time (see principle 8). Cookie banners were left on the pages: they are part of
  what a visitor meets and I note them where they cost the first screen.
- **Measured, not guessed.** Fonts below are the computed `font-family`, size and weight of the page's first `h1`, `h2` and `p` at 1440.

## 1. SaaS marketing sites (10)

For each: what the first screen and the scroll showed, then **Take**, **Leave** and **Why for a trust-heavy audit product**.
FillScore's bar: a visitor deciding whether to connect an exchange key must see what is measured, from what, and how to check it.

### cal.com (https://cal.com/)
Cal Sans at 80 px / 700 for the headline, 16 px body. The headline has inline objects set into the sentence (a photo chip, a "UTC"
clock, an "Intro call 10:00 PM" chip): the product's own vocabulary used as ornament inside the type. A big dark primary button, a
lighter secondary, one line of reassurance under them ("No credit card required"). 15 canvases on the page.
- **Take:** the inline product object inside the headline (FillScore's equivalent: a small grade stamp or a "$52.08" chip set into the
  sentence). One primary action, one reassurance line, large tap targets (the buttons are about 64 px tall at 1440).
- **Leave:** the heavy display weight at 700 and the 15 canvases; the "for agents" strip. A dense bold headline reads as friendly, and
  an audit should read as exact.
- **Why:** a product object in the headline proves the thing is real in the first second; weight and playfulness would work against
  "calm and verifiable".

### Linear (https://linear.app/)
Dark rounded frame, Inter Variable at 44 px / 590 for the headline, 15 to 16 px body. The hero is followed at once by a real product
window with a typing cursor in a prompt: the first screen is half product. A one-line announcement bar above the nav.
- **Take:** the product window as the hero's second half, built from the real app's components (FillScore: Home with demo data, see D3).
  Tight tracking and a medium weight (590) at display size give authority without shouting. The one-line announcement bar is a good
  place for "Scoring v2.3.0, published 2026-xx-xx".
- **Leave:** the typing-cursor animation inside the window (it is a number-free effect, but a typing demo of an AI prompt fits an advice
  product; FillScore's Ask card is a past-tense query tool). The all-dark first screen (FillScore keeps paper and ink as its signature).
- **Why:** showing the real app beats describing it; trust comes from the product being visible.

### Vercel (https://vercel.com/)
Geist Sans, 64 px / 400 for the headline, 56 px / 450 for section heads, a single black triangle with a soft radial glow as the only
image, three short lines to the right, a monochrome logo row. Off-white ground (not pure white), black pill buttons, outlined
secondary.
- **Take:** restraint. One mark, three lines, one row of logos, no stock photos. Light weights at large sizes. An off-white ground.
  Geist is already FillScore's UI face (OFL).
- **Leave:** the "agentic" copy and the logo row of customers (FillScore has no real users yet, `docs/SRS.md` section 11 item 1; a logo
  row would be fabricated social proof).
- **Why:** an empty-looking page can be the most credible one; it also costs the fewest bytes.

### Stripe (https://stripe.com/)
Sohne at 48 px / 300 for the headline, a two-tone headline (ink, then slate-blue), a thin ruled frame around the content column, a
flowing gradient ribbon at the right that crosses the text, a live figure above the headline ("Global GDP running on Stripe:
1.76806589%", it changed between my two captures: 1.76806589 then 1.76806602).
- **Take:** the two-tone headline (first clause in ink, the rest in a muted tone) as a way to put the finding first and the gloss
  second. Light display weight (300) reads as precise. The thin ruled column gives structure without cards.
- **Leave:** the ribbon (it lowers contrast behind text where it crosses the headline) and **the ticking figure**: a number that
  changes by itself is a number the browser makes up, which breaks FillScore's rule that the browser computes no figure shown
  (DESIGN.md invariant 1) and the new "no count-up" rule.
- **Why:** Stripe is the closest tonal neighbour (finance, developers, trust), so its restraint is the model and its counter is the
  explicit anti-pattern.

### Resend (https://resend.com/)
Black ground, a serif display headline at 96 px (Domaine, weight 400) over a sans body (Inter, 18 px), a dark 3D object at the right, a
"Copy agent prompt" ghost button. 5 videos on the page.
- **Take:** a serif display face against a sans body is a strong, calm pairing, and it shows how far a single typographic decision goes.
- **Leave:** the 3D object and the videos (weight, no meaning); the all-black page.
- **Why:** FillScore already has a serif-adjacent story in the printed receipt; the lesson is that the headline face can carry the brand
  alone. A hero object that means nothing is the cost we decline.

### Raycast (https://www.raycast.com/)
Dark page, a red diagonal light streak behind a centred headline (Inter 64 px / 600), a pill "Announcing" card with a glowing border.
- **Take:** nothing structural. The glow on a single announcement card is a clean way to flag one new thing.
- **Leave:** the streak (the headline and subline sit over the streak) and the black ground.
- **Why:** contrast over a gradient is the first thing a WCAG check fails; an audit product should not need a light show.

### Mercury (https://mercury.com/)
Arcadia (a light grotesque), 49 px / 480 on a full-bleed photographic landscape with a desk placed in it; an email field and a "Launch
demo" button side by side. The 404 page (captured on `/banking`) is a calm illustrated page with two clear actions.
- **Take:** an email field and a "Launch demo" button as the pair in a hero (FillScore: "Open a demo audit" beside "Connect a read-only
  key"). The tone of the 404: plain apology, a reason, two actions.
- **Leave:** the photograph; the small legal line set over the photograph (low contrast, not measured).
- **Why:** Mercury sells the same promise (money, trust) and does it with mood; FillScore can do it with evidence.

### Ramp (https://ramp.com/)
Lausanne 64 px / 400, a wide product window under the headline, an email-capture row with a yellow-green button, a dotted background,
and a footer ticker of counters ("Invoices processed: 7,932 ...") that rolls digits.
- **Take:** the large product window with real-looking data; a dotted ground as a quiet texture.
- **Leave:** **the rolling counters**, for the same reason as Stripe's; and the yellow-green button (not a colour that survives a
  contrast pair on white).
- **Why:** the product window is the right idea; the counters are the wrong one for numbers that must be exact.

### PostHog (https://posthog.com/)
A playful "desktop" page: icon dock, window chrome, a cartoon mascot, a typing prompt, a tabbed product demo in a bright purple frame.
- **Take:** tabs that switch a demo panel in place ("Ask / Give context / Ship") are a good pattern for showing three audit views
  without three pages.
- **Leave:** everything else. Humour and a mascot are PostHog's brand, not a finance auditor's; the window metaphor adds chrome.
- **Why:** a distinctive world is memorable, but FillScore's world is paper and ink; adopting another world dilutes it.

### Plausible (https://plausible.io/)
System UI font at 48 px / 800, a two-colour headline, then the public dashboard picture: one KPI strip (six figures, each with a small
change), one large area chart with labelled axes, two tables with a tinted bar behind each row and the value right-aligned, tabs above
each table.
- **Take:** the dashboard composition is the best reference for FillScore's Home: **one chart, one strip of figures, two ranked tables
  with bars behind the rows.** Right-aligned, tabular figures. Axis labels on the chart.
- **Leave:** the small letter-spaced uppercase labels (FillScore's floor is 12 px, sentence case, DESIGN.md section 4); green and red change arrows
  (money is never coloured good or bad); the system-ui font.
- **Why:** it is the clearest published example of a data-dense screen that stays calm.

## 2. Galleries and the 10 striking, clean sites

Sources checked on 2026-12-17: Made in Webflow (https://webflow.com/made-in-webflow/websites), Awwwards Sites of the Day
(https://www.awwwards.com/websites/sites_of_the_day/), Awwwards Developer (https://www.awwwards.com/websites/developer/), Awwwards
Animation (https://www.awwwards.com/websites/animation/), Godly (https://godly.website/), Land-book (https://land-book.com/, 390 only,
see section 0), SaaS Landing Page (https://saaslandingpage.com/).

What the galleries are like, honestly:
- **Awwwards (three lists)** is dominated by portfolios, studios and campaign sites with 3D and heavy scroll choreography; the ones
  that carried a product were few. Each card carries "DEV" and "SOTD" badges, which is the gallery's own signal, not a quality
  measure for a finance product. The first screens are large images; the best idea to take is the *grid of equal cards with a quiet
  caption line*, not the sites.
- **Godly** is a dense wall of autoplaying video thumbnails (34 `<video>` elements on its home page): an example of what the budget in
  D2 rules out for FillScore's own pages.
- **Made in Webflow** skews to templates and portfolios in its first 18 entries (hero-section templates, personal sites, a
  coming-soon page); I picked nothing from it.
- **SaaS Landing Page** is the most useful: real SaaS home pages in a calm grid with filters by section type (Pricing, Features, FAQ).

The ten I picked, each both visually distinct and clean enough to be a plausible neighbour of an audit product:

| # | Site | What it shows | Take | Leave |
|---|---|---|---|---|
| 1 | Baseten (https://www.baseten.co/) | Isometric green cubes in a pale grid, 64 px light headline, outlined tiles, a stats row (99.99%, 20+, 16B+) | Equal outlined tiles; a stats row of three figures; a huge wordmark footer | The isometric illustration |
| 2 | Trustly (https://www.trustly.com/) | A calm white page, 52 px headline, a rounded dark video panel, pale grey-green sections with soft cards | Wide calm spacing; two-tone body copy in a statement paragraph (dark then grey) | The video panel and the cookie wall that sits over it |
| 3 | Voyc (https://voyc.ai/) | Regulated-finance product; pastel gradient, an italic serif accent inside a sans headline ("Find what's *costing* you") | The single italic word inside a sans headline as emphasis | The gradient figures |
| 4 | Vonder (https://www.vonder.ai/) | Enormous serif wordmark across the full width, an editorial photograph, italic subline | A full-width wordmark as the brand moment (FillScore: the stamp, not a photo) | The photograph and the eyewear context |
| 5 | Autopilot (https://launch.joinautopilot.com/) | Dark finance-adjacent page, floating chart tiles around a portrait, a very large wordmark bottom-left | Floating small chart cards as an arrangement (FillScore: three demo receipts) | The portrait, the dark-only ground |
| 6 | Teamtailor (https://www.teamtailor.com/en-us/) | A rounded full-width photograph with one line set on it, a logo row below | One short line (4 words) as a hero statement | The photograph, the logo row |
| 7 | Slate (https://slateteams.com/) | Warm off-white ground, deep green ink, a headline with a clear period rhythm ("Create more. Edit less. Stay on brand."), a pill nav | The pill nav, the green-black primary button on warm white; sentence rhythm | The three portraits |
| 8 | Grail (https://grail-app.com/) | Black ground, a huge condensed serif headline, floating patterned cards | The idea of cards as objects (our receipts) | Everything else; the ground is too dark for body text |
| 9 | Drime (https://drime.cloud/) | Deep green ground, product window with floating chips, a rounded nav bar | Floating chips on the product window ("Backup completed") as the way to say "this part is measured" | The saturated green |
| 10 | Invoyr (https://www.invoyr.io/) | Dark photo, a bright green headline accent, pill buttons | The single bright accent on a headline word | The photo |

## 3. Product UI and data-dense finance tools

| Source | What I saw (public) | Take | Leave |
|---|---|---|---|
| Linear docs and changelog (https://linear.app/docs, https://linear.app/changelog) | Inter Variable at 13 to 15 px for controls and 16 px body; a changelog that is a long, dated, single-column feed with a video or image per entry; 23,000 px tall | A dated changelog as a trust surface (FillScore has `/changelog`); 13 px for controls only, never for text people read | The 13 px body in tables (our floor is 12 for labels, 14 for table text) |
| Vercel docs, Web Analytics (https://vercel.com/docs/analytics) | Dashboard screenshot with three KPI tabs (Visitors, Page views, Bounce rate), a single area line with a dotted final segment for incomplete data, small green and red change chips, left nav, right "On this page" | The dotted final segment for an incomplete period (an honest unfinished-data mark); the "On this page" rail for long docs | Coloured change chips |
| Stripe docs, Web Dashboard (https://docs.stripe.com/dashboard/basics) | A 4-part layout: top product tabs, left nav, content column about 800 px wide, right in-page nav; a keyboard-shortcut hint ("press ? for a list") | The 800 px reading column; shortcut sheet on `?` (already on FillScore's list, FEATURES.md); copy-as-Markdown on docs pages | Nothing significant; it is the most readable page in this study |
| PostHog docs, dashboards (https://posthog.com/docs/product-analytics/dashboards) | Tiled dashboard cards, plain tables of options, a table "Who is it for?" that maps roles to uses | "Who is it for" as a two-column table at the top of a feature page | The desktop-window chrome |
| Mercury banking page and 404 (https://mercury.com/banking) | Product-shot cards; a polite 404 with two actions | The 404 copy pattern: plain cause list, two buttons | Decorative tiles |
| Plausible public dashboard picture (https://plausible.io/) | KPI strip, area chart, bar-backed tables, tabs | See section 1: the main composition reference | small letter-spaced caps; green/red arrows |
| Koyfin (https://www.koyfin.com/) | A finance research tool: 88 px headline (Aktiv Grotesk 500), a dense dark app window below, an "Ask Koyfin AI" floating button | Dense tables are acceptable when set in a dark frame inside a light page; the frame separates "app" from "marketing" | The floating chat button (it sits over the content) |
| Kaiko (https://www.kaiko.com/) | Crypto market data; IBM Plex Sans 64 px / 300 on deep blue, a sliding logo row, letter-spaced caps labels | Plex for a data voice; "SOC-2 Type II" style badges as explicit checkable claims (FillScore: the published packages, the offline-reproducible results) | Letter-spaced caps labels; the blue gradient |
| Talos (https://www.talos.com/) | Institutional crypto trading; black ground, a grid of animated small yield-curve-like canvases, a rotating phrase under the headline that overlaps ("anywhere / safely" collide with the line above) | The grid of small, equal, labelled chart tiles as an image of "many orders" (FillScore: a field of 245 tiny order receipts) | The rotating text (it overlapped itself in my capture: a layout bug an audit product cannot have) |

What these tell FillScore about tables and charts: figures are right-aligned and tabular; one primary chart per screen; ranked tables use a
bar behind the row instead of a second chart; an incomplete period is drawn dashed, not left blank; there is almost always a date
range control and a "last updated" cue; and the best ones leave the chart's axis labels at 12 to 13 px.

## 4. What FillScore has today (baseline for the redesign)

From `DESIGN.md` (design v5) and the repository, read on 2026-12-17:
- Marketing site: paper-and-ink tone, GSAP story, Lenis smooth scroll and a SplitText line reveal already exist on the landing page
  (`app/components/marketing/LandingMotion.tsx`), all loaded by dynamic import, guarded by `app/lib/motion.test.ts` (no count-up, no
  `ScrollSmoother`, `scrub` and `pin` only under `components/marketing/`, Lenis and ScrollTrigger only by dynamic import).
- App: sidebar of nouns, 14 px body, 12 px floor, white cards on a neutral grey ground, Geist Sans for UI, Cabinet Grotesk for page
  titles and KPI figures, Departure Mono in receipts. Themes Light, Dark and System.
- **A conflict with the new order, in code that production does not use.** `app/ui/Figure.tsx` (and the v3 lab's `Counter.tsx`) mount
  `@number-flow/react` to roll a number from the old value to the new one after a user action (the old rule was "never on first
  load"). I checked who imports it: only the kept v3 design lab (`design-lab/v3/*`) and its own test; no production page does, so the
  live app and landing page show no rolling digit today. The new order forbids number tweening outright (the browser must not
  compute a number, and a rolling digit shows values that were never served). D2 therefore proposes deleting `Figure.tsx`, its test
  and the `@number-flow/react` dependency together with the v3 lab pages that use them; it is an open decision for Deepanshu, not
  changed here. (An earlier draft of this note said the app still rolled numbers; that was wrong.)
- The landing demo cards (`app/components/marketing/DemoCards.tsx`) show the text "LOADING" until all fetches finish and have no time
  limit: while Render wakes (30 to 60 seconds on the free tier) a visitor sees "LOADING" with no explanation. D2 designs the fix and D3
  shows it.
- v5's own audit (`docs/design/v5/AUDIT.md`) found 3,670 text nodes under 12 px and 588 phone tap targets under 44 px at that time;
  v5 fixed the text size and the checks live in `e2e-shots/audit5.ts`.

## 5. Ten principles for FillScore's design language

1. **Show the evidence next to the claim.** Every figure sits within one line of its source and its provenance label ("synthetic
   trader, real Binance prices", "measured", "insufficient data"). A page that cannot show where a number came from does not show the
   number. (Plausible and Vercel put the dashboard picture in the hero; neither labels its source; FillScore must.)
2. **Paper and ink is the brand, not a skin.** The receipt, the stamp and the torn edge are FillScore's own objects; no stock photo,
   3D object, mascot or gradient ribbon. Distinctiveness comes from these objects and from type, which is also the cheapest thing to
   load. (Against Resend's cube, Mercury's landscape, PostHog's world.)
3. **Show the real product, with real demo data, from the API.** The second half of the hero is the working Home screen, not a mock.
   (Linear, Ramp, Plausible.) A mock would be fabricated data.
4. **Light display type, firm body type.** One display face at weight 300 to 500 with tight tracking for headlines (Stripe 300, Vercel
   400, Linear 590), one UI sans for everything else at 16 px body and 14 px in tables, a mono only for ids, hashes and receipts. No
   text under 12 px, no letter-spaced caps under 12 px.
5. **Numbers are still.** No count-up, no ticker, no rolling digit, no tween of any value. A number appears at its final served value
   and may fade or slide in as a whole. (The explicit anti-pattern: Stripe's and Ramp's live counters.)
6. **Motion explains, it does not entertain.** Allowed: hero entrance, one reveal per section, route transitions, hover and press
   feedback; each 120 to 700 ms with one easing family; each has a reduced-motion form that shows the finished frame. Not allowed:
   tables, numbers, forms, charts' data. A route transition never leaves two copies of a page in the DOM.
7. **One chart, one strip, two ranked tables.** The data-dense screen has a single primary chart with labelled axes, a strip of
   figures, and ranked tables with a bar behind each row; figures right-aligned and tabular; an incomplete period drawn dashed; money
   never coloured good or bad. (Plausible, Vercel docs.)
8. **Every state is designed, and every wait has an end.** Loading has a visible time limit and a real fallback (skeleton at once, an
   explanation at 3 s, a retry and a cached "last measured" at 8 s); empty, error and "insufficient data" states have words, a reason
   and a next step. A screen that says LOADING forever is a defect. (FillScore's own demo cards today.)
9. **Past tense, plain sentences, one idea per screen.** Short statement heads that read as findings ("Eleven orders paid more than
   quoted."), never advice or prediction, "coincided with" never "caused". Two-tone statements (finding in ink, gloss in muted) as in
   Stripe and Trustly. One primary action per screen.
10. **Fast is part of trust.** Landing LCP at most 2.5 s and CLS at most 0.05 on a throttled mobile profile; the heavy tools (GSAP
    plugins, Lenis) load only on marketing pages and only after first paint; no autoplay video, no canvas heroes. (Godly's 34 videos
    and cal.com's 15 canvases are what this principle declines.)

## 6. Open points carried to D2

- Delete `@number-flow/react`, `Figure.tsx` and the v3 lab pages that import them (conflicts with principle 5; production does not use
  them). Decision for Deepanshu.
- Serif or not: Resend, Voyc, Vonder and Trustly all use a serif or italic accent to separate "voice" from "interface". A serif
  headline face (D2 proposes the candidates and licences) would differ from today's Cabinet Grotesk.
- Whether the marketing site stays paper-toned (my recommendation) or moves to a white and ink page with the paper only in the
  objects.
