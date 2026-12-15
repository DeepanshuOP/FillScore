# Demo video script (2 minutes) and the 60-second spoken summary

*For Deepanshu to record. Written 2026-12-15 from the code of that day: every button name below is the label in the code (file named), and
the clicks follow the end-to-end tests that exercise the same screens. `docs/launch/DEMO_SCRIPT.md` (2026-11-22) is the older 90-second
and 3-minute plan; this script replaces it for the launch video.*

## Before recording

- Open <https://fill-score-kappa.vercel.app/app?userId=demo-moderate> once, two minutes before recording: the free API instance sleeps and
  the first answer can take about a minute.
- Save one signed report of the demo account in advance (shot 8 needs a file). The Reports page offers no download for a demo account
  ("Demo accounts have no signed report", `frontend/e2e/v5-pages.spec.ts`), so save it from the API address in a browser tab:
  `https://fillscore-api.onrender.com/api/evidence/pack?kind=scorecard&userId=demo-moderate` (save as `demo-pack.json`). Make a second copy
  named `demo-pack-changed.json` and change one digit of one figure in it.
- Get the key fingerprint: `curl https://fillscore-api.onrender.com/api/evidence/public-key`. On 2026-11-22 it was `ba11aa53c4961be4`;
  use what it says on the day.
- Browser: clean profile, 1920 x 1080, zoom 110%, light theme, no bookmarks bar, no other tabs. Nothing private on screen: no `.env`
  file, no dashboard of a hosting service, no key.
- Captions burned in (many people watch without sound). Cursor visible. No music with lyrics.

## Shot list (2:00)

Say the words in the right column; they are past tense and give no advice. Times are cumulative.

| # | Time | Screen | Exact clicks | Say |
|---|---|---|---|---|
| 1 | 0:00 | Landing page `/` | none; hold on the hero for 3 s | "FillScore audits crypto orders that already happened. It measures what each order cost against public market data. It does not predict and it does not advise." |
| 2 | 0:10 | Landing page, then `/demo` | click **Try the demo** (top bar, `MarketingNav.tsx`) | "There are three sample traders. Their trading is synthetic. Every fill price comes from real public Binance trades of January 2024." |
| 3 | 0:20 | `/demo`, then Home of `demo-moderate` | on the card **Mixed orders, mixed hours**, click **Open** (`DemoChoice.tsx`) | "This one mixes market and limit orders across the day." |
| 4 | 0:28 | Costs | sidebar, **Costs** (`nav.ts`) | "Costs shows where the money went. The three parts, fees, unfilled orders and execution cost, add up to the total." Point at the card **Where the cost came from**. |
| 5 | 0:42 | Orders, then one receipt | sidebar, **Orders**; click the first row of the ledger | "Each order has a receipt. Every figure on it names the stored field it came from." Hold on **Public trades around this order** (`OrderReplay.tsx`): "This chart shows the public trades around this order, buyer- and seller-initiated, with the order's own fills marked." Press Escape. |
| 6 | 1:00 | Fills | sidebar, **Fills**; click the info button **About: Against public trades** in the column header (`fills-against-public.spec.ts`) | "Each fill is compared with the public trades on Binance at that moment: the last buyer-initiated and the last seller-initiated trade, each no older than five seconds. Where there was no such pair, the cell says insufficient data, never zero." Point at the tile **Public-trade coverage**. |
| 7 | 1:15 | Check an exchange export | sidebar, **Check an exchange export**; click **Try the sample file** (`CsvCheckPanel.tsx`) | "This works without an account. The sample file's fills are compared with the public price at their second. Nothing is stored." |
| 8 | 1:28 | `/verify` | open `/verify`; choose `demo-pack.json`; paste the fingerprint; then choose `demo-pack-changed.json` | "A signed report can be checked here, in the browser. The file is not uploaded. One changed digit, and the check fails and names the file." |
| 9 | 1:42 | `/evals` | open `/evals`; scroll to the table with the row **New: the model returns typed claims** | "A language model explains the figures, but it never writes a number. This page publishes the evaluation, with its caveats: it is small, one account and one model." |
| 10 | 1:52 | `/docs/api` | open `/docs/api`; let the reference load | "Everything on screen is also an API with an OpenAPI description." |
| 11 | 1:58 | End card | none | Text: "Audits the past. Never predicts, signals or advises. Open source." |

If the video runs long, cut scene 10 first, then scene 7. Do not cut scene 9's sentence about the caveats.

## What not to say or show

- No real user has been scored yet: do not imply one has. If the real-account validation (`REAL_ACCOUNT_RUNBOOK.md`) has passed by the
  recording day, one sentence may say "it was also run on my own account", with nothing from that account on screen.
- Do not say a cost "could be saved", or that a trader "should" do anything.
- Do not describe the AI review as an audit of the whole account (it audits one symbol, and the page says which).
- Do not show the demo's grade as a quality judgement of a real person: the traders are synthetic.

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
