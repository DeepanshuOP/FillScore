# Demo video script (2 minutes) and the 60-second spoken summary

*For Deepanshu to record. Rewritten 2026-12-24 for the current design (v9): every button name below is the label in the code (file named), and
the clicks follow the browser tests of the same screens. The scenes for a longer interview walk-through are in `docs/launch/DEMO_SCRIPT.md`.*

## Before recording

- The demo pages open at once, because the site keeps the demo accounts' answers. Three things still need the free API server, which sleeps:
  `/docs/api`, saving a signed report, and the fingerprint. Open `https://fillscore-api.onrender.com/api/version` two minutes before
  recording and wait until it answers.
- Save one signed report of the demo account in advance (scene 9 needs a file). The Reports page offers no download for a demo account
  ("Demo accounts have no signed report", `EvidencePanel.tsx`), so save it from the API address in a browser tab:
  `https://fillscore-api.onrender.com/api/evidence/pack?kind=scorecard&userId=demo-moderate` (save as `demo-pack.json`). Make a second copy
  named `demo-pack-changed.json` and change one digit of one figure in it.
- Compare the key fingerprint: `curl https://fillscore-api.onrender.com/api/evidence/public-key`. On 2026-12-24 it was `ba11aa53c4961be4`, the
  one the verify page prints.
- Browser: clean profile, 1920 x 1080, zoom 110%, light theme, no bookmarks bar, no other tabs, and reduced motion off (the opening zoom is
  scene 1). Nothing private on screen: no `.env` file, no dashboard of a hosting service, no key.
- Captions burned in (many people watch without sound). Cursor visible. No music with lyrics.

## Shot list (2:00)

Say the words in the right column; they are past tense and give no advice. Times are cumulative.

| # | Time | Screen | Exact clicks | Say |
|---|---|---|---|---|
| 1 | 0:00 | Home `/`, "Every fill has a cost your exchange never showed." | none; do not touch the page while the chart zooms from a day to one second (about 5 s; a click or a key stops it) | "This is a real day of public Bitcoin trades, and one sale by a synthetic trader in it. FillScore measures what a past fill cost against the public trades of the same second. It does not predict and it does not advise." |
| 2 | 0:12 | Home, "Five minutes after one fill" | scroll slowly | "Then it follows the price for five minutes. This shows what coincided with the fill, not what moved the price." |
| 3 | 0:20 | `/demo`, "Pick a trader to open." | click **Try the demo** (top bar, `MarketingNav.tsx`) | "Three sample traders. Their trading is synthetic; every fill price comes from real public Binance trades of January 2024. Each card shows two grades that measure different things: the measured score, and the earlier rule-based one." |
| 4 | 0:32 | Home of `demo-moderate` | on the card **Mixed orders, mixed hours**, click **Open** (`DemoChoice.tsx`) | "This account cost fifty-two dollars and eight cents in one month, most of it fees." Point at **Total cost** and **Cost per day**. |
| 5 | 0:42 | Home, the Ask card | click **Which orders cost the most?**, then the first order id under **Open the receipt of an order** (`AskHome.tsx`) | "A language model chose which measured values answer the question. Code wrote the sentence and placed every figure. This answer is recorded, and the page says so." |
| 6 | 0:54 | The receipt | hold, then press Escape | "Each order has a receipt. This one never filled, so its cost is modelled, not paid, and it says that too." |
| 7 | 1:02 | Orders, then a receipt with a chart | sidebar, **Orders** (`nav.ts`); click the first row; hold on **Public trades around this order** (`OrderReplay.tsx`); Escape | "For a filled order, the receipt shows the public trades around it, with the order's own fills marked." |
| 8 | 1:14 | Fills, then Flagged orders | sidebar, **Fills**; click the info button **About: Against public trades** (`TradesLedger.tsx`); then sidebar, **Flagged orders**; click the rule **Unfilled order** (`RulesView.tsx`) | "Each fill is compared with the last buyer- and seller-initiated trades, each at most five seconds old. Without such a pair the cell says insufficient data, never zero. Fixed rules set some orders aside for review." |
| 9 | 1:30 | `/verify`, "Check a signed report" | click **Choose a report file**, pick `demo-pack.json`; click **Use FillScore's published fingerprint**; then **Choose another report file**, `demo-pack-changed.json` | "A signed report is checked here, in the browser. The file is not uploaded. One changed digit, and the check fails and names the file." |
| 10 | 1:44 | `/evals` | open `/evals`; scroll to the row **New: the model returns typed claims** | "This page publishes the evaluation of the language model, with its caveats: it is small, one account and one model." |
| 11 | 1:52 | `/docs/mcp` | open `/docs/mcp`; hold on the command | "The same audit can be read by an AI client, with a key that can only read." |
| 12 | 1:58 | End card | none | Text: "Audits the past. Never predicts, signals or advises. Open source." |

If the video runs long, cut scene 11 first, then scene 2. Do not cut scene 10's sentence about the caveats.

Numbers said aloud and their source: $52.08 is the total of `demo-moderate` (`frontend/app/lib/home/home-data.json`, `total`); its fees are $41.98
(`parts`). Scene 1 shows a day of 3 January 2024 and a sale of 0.004241 BTC (`frontend/public/trade/manifest.json`).

## What not to say or show

- No real user has been scored yet: do not imply one has. If the real-account validation (`REAL_ACCOUNT_RUNBOOK.md`) has passed by the
  recording day, one sentence may say "it was also run on my own account", with nothing from that account on screen.
- Do not say a cost "could be saved", or that a trader "should" do anything.
- Do not describe the AI review as an audit of the whole account (it audits one symbol, and the page says which).
- Do not show the demo's grade as a quality judgement of a real person: the traders are synthetic. All three have a measured A, so do not say
  the measured score tells them apart.

## The 60-second spoken summary

For an interview or the start of a call. About 150 words.

> "FillScore is an open-source auditor for crypto trades. It looks at orders that already happened and measures how well they were executed:
> the spread paid, how far the price moved during the order, the fees, and what unfilled orders cost. It compares each fill with the public
> trades on Binance at that moment, so the spread is measured, not guessed.
>
> Three rules shaped it. It audits the past and never advises. A language model can explain a result, but it never writes a number: in the
> Ask feature the model returns typed claims and code writes the sentence. And a result can be checked without trusting me: scores carry a
> version and a hash, and signed reports verify in the browser.
>
> It runs on free hosting. The demos are synthetic traders on real prices, and no real user has been scored yet. Every performance and
> evaluation number I quote comes with its source and its limits."
