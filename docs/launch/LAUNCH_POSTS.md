# Launch posts

*Drafts for Deepanshu. Written 2026-12-15, checked again on 2026-12-24. Nothing here has been posted. Every post is past tense, gives no advice,
and every number carries its source and date; all of them were measured in this repository. `<repo>` is <https://github.com/DeepanshuOP/FillScore>
and `<site>` is <https://fill-score-kappa.vercel.app>; the demo opens at `/demo` at once, also while the free API server sleeps. Images for a
post: `docs/design/v9/release/` (`home-1440.jpg` or `demo-1440.jpg`; say that the trader is synthetic). If the real-account
validation (`REAL_ACCOUNT_RUNBOOK.md`) passes first, change "No real user has been scored yet" as that runbook's step 5 says.*

Numbers used below, with their sources (do not add others without a source):

| Number | Source |
|---|---|
| Typed claims: 12 of 12 answers passed every check; old placeholder path: 5 of 12 used unchanged (12 questions, one demo account, one model, one run each, 2026-11-23) | `ml-service/evals/ask_claims_runs/summary.json`; `docs/EVALUATION.md`; `/evals` |
| 0 gated violations across 36 recorded audit runs, 6 invariants each (2026-11-22, run again 2026-12-24) | `python ml-service/evals/run_offline.py`; `docs/EVALUATION.md` |
| Whole-history summary on a synthetic 40,000-order account: one answer in 17,140 ms before, 10.6 requests/s after, at 10 connections, one laptop (2026-12-05) | `docs/PERFORMANCE.md`, "Order aggregates" |
| Demo fill prices: real public Binance trades of January 2024 | `README.md`; `ml-service/demo_v2/out/manifest.json` |

## LinkedIn

> I built FillScore, an open-source auditor for crypto trades. It looks at orders that already happened and measures how well they were
> executed against public market data: the spread paid, how far the price moved during the order, the fees, and what unfilled orders cost.
> It never predicts and never advises.
>
> Two things I learned building it:
>
> 1. Checking a language model's text after the fact is a filter, and filters are expensive. In the "Ask" feature I stopped letting the model
> write sentences. It now returns typed claims (a claim type and the ids of measured values), and code writes the sentence. On 12 fixed
> questions about one demo account, with one model and one run each, all 12 typed answers passed every check, against 5 of 12 for the
> old placeholder path (measured 2026-11-23; small, and the caveats are published on the site's /evals page).
>
> 2. Indexes do not fix a query whose answer depends on everything. The whole-history summary of a synthetic 40,000-order account took
> 17 seconds for one answer. Per-day aggregates, with the slow path kept as the test oracle, brought it to about 10 requests a second at 10
> connections, on one laptop (measured 2026-12-05; not a production figure).
>
> What it is not, yet: no real user has been scored. The demos are synthetic traders on real January 2024 Binance prices.
>
> Code, method and every caveat: <repo>. Feedback on the method is welcome.
>
> \#opensource #python #typescript #llm #crypto

## Show HN

**Title:** Show HN: FillScore – an open-source auditor of past crypto trade execution

(Under 80 characters. It names what it is; it does not say "best" or "free money".)

**First comment (by Deepanshu, posted right after the submission):**

> I built FillScore to answer one question from public data: how well were orders executed? It reads past trades with a read-only exchange
> key (it refuses a key that can trade or withdraw) and measures, per order, the spread paid, how far the price moved during the order,
> what unfilled orders cost, and fees against the account's stated rates. For Binance the spread is measured from public trades that carry
> the aggressor side, not estimated.
>
> Three design rules:
> - It audits the past. It does not predict or advise.
> - A language model never writes a number. In the Ask feature the model returns typed claims (a type and the ids of measured values) and
> code writes the sentence. On 12 questions over one demo account, one model, one run each, 12 of 12 typed answers passed every check against
> 5 of 12 for the old placeholder approach (2026-11-23). Small; the caveats are on the /evals page.
> - Results are checkable: scores carry a version and an integrity hash, and signed reports (Ed25519 over a manifest of SHA-256 hashes)
> verify in the browser or with a Node script that uses only built-in crypto.
>
> Limits, plainly: no real user has been scored yet (I have not traded on Binance yet); the three demos are synthetic traders on real
> January 2024 prints; the expected-cost model is fitted on one month; the performance numbers in the repo are from one laptop.
>
> The research record, including what I got wrong, is in the repo. I would like criticism of the method most of all.

Show HN rules (official page, <https://news.ycombinator.com/showhn.html>, read 2026-12-15): the project must be something people can
try (the demo needs no sign-up, so it qualifies), the title starts with "Show HN", and landing pages and fundraisers are not allowed. Do
not ask anyone to upvote. Stay in the thread for the first hours and answer questions yourself.

## X thread

1. I built FillScore, an open-source auditor for crypto trades. It measures how well past orders were executed against public market data:
   spread, price movement during the order, fees, unfilled orders. It never predicts or advises. <site>
2. For Binance the spread is measured, not guessed: public trades carry the aggressor side, so each fill is compared with the last buyer-
   and seller-initiated trades before it, each at most 5 s old. No such pair: "insufficient data", never zero.
3. A language model explains results but never writes a number. In Ask it returns typed claims and code writes the sentence: 12 of 12
   answers passed every check vs 5 of 12 for the old placeholder path (12 questions, 1 demo account, 1 model, 2026-11-23). Caveats: /evals
4. Signed reports verify in your browser; the file is not uploaded. Scores carry a version and a hash.
5. Limits: no real user has been scored yet; the demos are synthetic traders on real Jan 2024 prices. Code and research record: <repo>

## Ten places to ask crypto traders for feedback

Communities, not individuals. Rules change: **read each community's current rules on its own site before posting**. The "Rule found"
column says what was found on 2026-12-15 and where. Where only a third-party mirror or nothing was found, that is stated; treat it as
unverified. Ask for feedback on the method; do not ask for upvotes, and disclose that you built it in the first line.

| # | Place | Rule found (2026-12-15) | Source | How to post |
|---|---|---|---|---|
| 1 | Hacker News, Show HN | Must be something people can try; title starts "Show HN"; no landing pages or fundraisers. | <https://news.ycombinator.com/showhn.html> (official) | The Show HN draft above. |
| 2 | Reddit r/algotrading | Strict self-promotion rules; promotional posts removed and accounts often banned; "free" or "just trying to help" does not change that. | Wiki page "rules of engagement", seen only through a mirror (`axebps-redlib.hf.space/r/algotrading/wiki/index/rules_of_engagement`); not read on reddit.com | Read the live wiki first. If promotion is out, ask a method question (how to measure effective spread from aggressor-flagged prints) without a link, and link only if asked. |
| 3 | Reddit r/CryptoCurrency | Promoting a project without disclosing personal ties counts as shilling; links to the subreddit must use the np format. | Rules seen only through a mirror; not read on reddit.com | Read the live rules and the expanded rules wiki. Disclose "I built this" in the first line. |
| 4 | Reddit r/BitcoinMarkets | No rule on self-promotion found in the search. | none found | Read the sidebar; the daily discussion thread may be the only place a tool fits. Ask a moderator first. |
| 5 | Reddit r/Daytrading | Posting needs an account at least 3 days old with 10 comment karma; a self-promotion rule was not found. | Mirror (`r-weld.vercel.app/r/Daytrading`); not read on reddit.com | Read the live rules. Mostly stock traders: post only if a crypto-execution question is on topic. |
| 6 | Reddit r/CryptoMarkets | Not checked. | none | Read the rules before anything else. |
| 7 | Hummingbot Discord (market-making bot community) | Server rules are in its welcome channel; their text was not found. Official news only in #announcements; staff never start DMs. | <https://hummingbot.org/community/discord/> (official) | Join, read the welcome channel, ask in a general or feedback channel whether a post is welcome. |
| 8 | QuantConnect forum | "Spam and other forms of promotional activity is not permitted in the community forum." | <https://www.quantconnect.com/codeofconduct> (official) | No promotion: a discussion of the execution-cost method only, with no product link unless the rules allow it when asked. |
| 9 | Elite Trader forum | Unauthorized advertisements or solicitations may be removed without notice and can end the membership; a separate section is for staff and sponsors' products. | <https://elitetrader.com/et/help/terms/> (official) | A method discussion in the relevant crypto subforum, not an announcement. |
| 10 | Bitcointalk | Full forum rules exist; breaking the main ones leads to a ban; rules of the self-moderated Project Development board not found. | <https://bitcointalk.org/index.php?topic=4923876.0> | Read the forum rules and the board's pinned posts; Project Development is where open-source tools are usually discussed. |

## Do not

- Do not write "save", "should", "will", "best execution compliant", "alpha" or "signal".
- Do not claim a real user, a user count or any production figure.
- Do not describe the Council (the nine-call review) as better than the single call: that comparison is small and on synthetic users.
- Do not post a real account's numbers without its owner's written permission.
