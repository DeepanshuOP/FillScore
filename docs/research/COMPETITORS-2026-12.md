# Competitors and adjacent products, December 2026

Research of 2026-12-15 for the order of 2026-12-16 (Phase 3). Method: public pages, public documentation and public pricing pages only; no log-in, no
sign-up, no form. Each source carries its URL; the date read is 2026-12-15 unless a page shows another date. Page text was treated as data: one
Kaiko documentation page contained a sentence addressed to AI agents that asked for an extra HTTP request; it was not followed.

## 0. How far to trust this document

- A claim marked **[snippet]** comes from a search-result summary and **[3rd-party]** from a review or news site. Neither is confirmed against the vendor.
- Direct fetch failed (HTTP 403, 404 or timeout) for: koinly.io, cointracker.io, tradersync.com, tradervue.com/pricing, okx.com help and fee pages, woox.io, bloomberg.com blog pages.
- Reddit and StackOverflow could not be searched by the research tool. There is **no verbatim retail forum thread** in section 6. The demand signal is indirect (vendor help centres, vendor blogs, news op-eds, regulatory text).
- "Not found" means not found on the pages read. It is not proof that a vendor lacks the feature.
- Prices are quoted as the pages showed them on the date read. Prices change; confirm before relying on one.

## 1. Crypto TCA and execution analytics

### Talos (institutional crypto EMS with TCA)
- **Target user:** institutional crypto trading firms, brokerages, asset managers.
- **Core features:** in-flight and post-trade TCA by venue, instrument and strategy; execution markouts (adverse selection); liquidity-quality views; venue uptime; pre-trade cost model that splits expected cost into liquidity cost and time risk.
- **Data sources:** consolidated top-of-book across connected exchanges; the client's execution history **through Talos** (it analyses orders routed through Talos, not an arbitrary exchange key). Arrival price is the median one-second mid at parent submission.
- **AI use:** none inside the TCA pages. A 2026 insight article describes a hypothetical advisory "pre-trade agent".
- **Pricing:** none public ("Request a demo"; `/pricing` returned 404).
- **Better than FillScore:** real-time and pre-trade analytics, a venue and algorithms to act on results, a consolidated multi-venue book, institutional scale.
- **FillScore does that they do not:** audits fills made anywhere with a read-only key; a letter grade a trader can read; a fee-tier check against the account's real tier; free; past-only by design.
- **Lessons within our rules:** use the same benchmark vocabulary (arrival price, interval VWAP, markouts); publish benchmark definitions; group comparable orders (marketable against limit). Skip pre-trade forecasts.
- **Sources:** https://www.talos.com/insights/interactive-post-trade-analytics-with-tca ; https://talos.com/our-solutions/analytics ; https://www.talos.com/insights/execution-insights-through-transaction-cost-analysis-tca-benchmarks-and-slippage ; https://www.talos.com/insights/before-the-first-fill-quantitative-pre-trade-analytics-and-the-agentic-future-of-digital-and-multi-asset-execution

### Kaiko (market data, indices, "Best Execution Pricing")
- **Target user:** regulators, custodians, banks, exchanges, funds, brokers; "200+ enterprise clients".
- **Core features:** a reference best bid/ask benchmark for proving a trade was at a fair price (MiCA, AIFMD, Dodd-Frank framing); level 1 and level 2 data with slippage and depth aggregations. No stand-alone TCA product on the main page.
- **Data sources:** top of book from about ten exchanges; a 10-second rolling average mid per exchange, VWAP across exchanges, an outlier filter, published every second.
- **AI use:** none stated for this product.
- **Pricing:** Best Execution Pricing "schedule a call". Data tiers published: level 1 aggregations from $1,000 a month, level 1 tick-level $1,500, level 2 aggregations $2,000, level 2 tick-level $2,500.
- **Better than FillScore:** a licensed, auditable reference benchmark; deep tick and order-book history for many venues.
- **FillScore does that they do not:** takes the user's own fills and produces a per-trade grade; Kaiko supplies only the market side.
- **Lessons:** store the benchmark inputs next to each graded fill (a timestamped, reproducible record is what auditors value); keep the method public. A paid data feed would break free-tier-first.
- **Sources:** https://www.kaiko.com/products/analytics/best-execution-pricing ; https://www.kaiko.com/resources/methodologies-kaiko-best-execution ; https://www.kaiko.com/products/l1-l2-data ; https://docs.kaiko.com/rest-api/cefi-spot-market-data/order-book-aggregations/price-slippage-aggregation

### Amberdata (now part of Kaiko)
- **Status:** `amberdata.io/pricing` and `/liquidity` redirect to Kaiko pages; Kaiko's page calls it its fifth acquisition. Treat as a legacy brand.
- **Target user:** funds, asset managers, banks, exchanges (North America).
- **Core features:** spot, futures and options order-book snapshots (one-minute), depth in 10/50/100 bps tranches, a liquidity-weighted average price for execution cost, a blog guide to computing slippage from snapshots.
- **Data sources:** exchange order books; history starts 2024-01-01 for Binance, Coinbase, OKX, Bybit (docs).
- **AI use:** "AI-powered market intelligence" (Kaiko's description); no detail found.
- **Pricing:** current prices not found.
- **Better than FillScore:** raw historical order-book depth and on-chain breadth.
- **FillScore does that they do not:** grades the user's own fills; Amberdata gives data and a how-to.
- **Lessons:** "do it yourself from snapshots" is the baseline FillScore has to beat with a ready grade; depth-at-bps is a deterministic, explainable context metric.
- **Sources:** https://www.kaiko.com/news/kaiko-acquires-amberdata-in-landmark-digital-asset-data-consolidation ; https://docs.amberdata.io/docs/analytics/spot/order-book-depth

### Anboto
- **Target user:** institutional traders; an application-only incubator for quant traders.
- **Core features:** TWAP, VWAP, Iceberg, IS and POV algorithms over CeFi and DeFi; pre-trade analysis; post-trade comparison with benchmarks and fee savings.
- **Data sources:** not published beyond "20+ venues". **AI use:** none stated. **Pricing:** none on the site.
- **Better than FillScore:** it executes orders and covers DeFi venues. **FillScore does that they do not:** audits any past fills; no execution lock-in.
- **Lessons:** "fee savings" is a legible headline; FillScore can state, in the past tense, fees paid against the tier the account held. The public page is thin (no method, no data, no price).
- **Sources:** https://anboto.xyz ; a third-party mirror page (lower confidence).

### BestEx Research
- **Target user:** buy-side and sell-side, equities and futures. Crypto: not on the home page.
- **Core features:** execution algorithms with published research (vendor claim: 37% lower arrival slippage than VWAP over a 140,000-order sample), market-impact and pre-trade models, "Pulse AI" assistants over its models by REST.
- **Pricing:** not found. **Better:** quantified research. **FillScore does that they do not:** crypto spot, retail and semi-pro, free.
- **Lessons:** publish the study size and benchmark behind any headline number; an assistant that calls a model and does not invent is the acceptable AI shape.
- **Sources:** https://www.bestexresearch.com . Note: BestEx Research is not BestX (below); search results mix them.

### Trading Technologies and Abel Noser TCA
- **Target user:** asset managers, asset owners, brokers ("over 500 firms").
- **Core features:** pre-trade, real-time and post-trade TCA, broker scorecard, 1,000+ metrics, anonymised peer universe, order-management integration.
- **Data sources:** client trade files through integrations, anonymised peer data.
- **AI use:** a September 2025 blog describes chatbots answering questions about volume, costs and expensive trades.
- **Pricing:** inquiry form. **Crypto TCA:** not found.
- **Better than FillScore:** peer benchmarking, broker scorecards, multi-asset, workflow integration.
- **FillScore does that they do not:** crypto-native venue and fee-tier logic, self-serve, free.
- **Lessons:** a chat that answers questions over already-computed numbers is accepted here; it fits our rules only if every number is a code-computed value. Peer percentiles need real user volume, so show "insufficient data" until it exists.
- **Sources:** https://tradingtechnologies.com/blog/tt-connect-blog/tca-readies-for-next-stage-in-evolution/ (2025-09-04) ; https://tradingtechnologies.com/tt-tca/

### Virtu Analytics / ITG (TradFi reference)
- **Target user:** institutional buy-side and sell-side. **Core features:** pre-trade, real-time with alerts and post-trade TCA with global peer data; algo wheel. **Crypto:** not found. **Pricing:** not found. **AI use:** not found.
- **Better:** decades of models and a peer universe. **FillScore does that they do not:** crypto, retail and semi-pro, free.
- **Lessons:** the TradFi standard report is arrival, VWAP and implementation shortfall with peer comparison; outlier alerts are a past-tense feature that fits our rules.
- **Sources:** https://www.virtu.com/solutions/workflow/ (pages are thin on specifics).

### CoinRoutes
- **Target user:** OTC and agency desks, prime brokers, asset managers. **Core features:** consolidated fee-adjusted book, smart routing, algorithms, TCA by order or in aggregate on five benchmarks, MiCA best-execution reports. **AI use:** none stated. **Pricing:** "Request demo".
- **Better:** routing and TCA in one chain; clear educational content. **FillScore does that they do not:** audits fills from any exchange without routing flow through it.
- **Lessons:** its academy lists the crypto-specific traps FillScore already handles or must state: no consolidated tape (say which venue set is the benchmark), fee normalisation across tiers and rebates, 24/7 markets with no close, a single-venue price as an incomplete benchmark.
- **Sources:** https://coinroutes.com/academy/transaction-cost-analysis-tca-digital-assets/ ; https://coinroutes.com/academy/best-execution-crypto-mica/

### BestX (State Street) and Bloomberg BTCA
- **BestX:** institutional FX and fixed income core; an "industry first Crypto TCA" at launch in 2022 (post-trade: cost to mid, spread, impact); benchmark "BestX Mid" is the median across about ten exchanges. Current status of the crypto module: not confirmed. Source: https://thefullfx.com/bestx-to-add-crypto-tca-to-service/ (2022-01-28).
- **Bloomberg BTCA:** terminal add-on; peer network of 800+ firms and 250+ benchmarks; configurable outlier flags and audit-ready reporting; a 2022 blog said it started with spot crypto pairs, the current product page lists no crypto [snippet]. Source: https://professional.bloomberg.com/products/trading/trade-analytics/btca/ .
- **Lessons (both):** "cost to mid" is a plain-language headline; a median-of-venues mid is defensible; outlier thresholds and an audit-ready export are what compliance buyers expect.

### CoinAPI EMS API and other items
- CoinAPI's "Understanding Execution Quality" guide tells developers to compare fills with bid/ask and VWAP using its historical order-book API: a do-it-yourself recipe that FillScore automates. https://www.coinapi.io/products/ems-api/docs/understanding-execution-quality
- WOO X markets an "Execution Quality Analytics" dashboard comparing slippage across five exchanges (aggregate marketing, not a per-user audit) [snippet]; sFOX publishes an execution report for its own clients (page 404, snippet only).
- **Closest retail analogue found:** none. No search surfaced a consumer tool that takes a read-only exchange key and grades the user's own fills.

## 2. Portfolio and tax trackers

| Product | Target user | Core features | Data sources | AI use | Pricing (public) |
|---|---|---|---|---|---|
| Koinly | retail and semi-pro filers, accountants | tax reports by country, cost-basis methods (FIFO, LIFO, HIFO, average, shared pool), fees folded into cost basis | read-only API keys, wallet addresses, CSV, manual; API sync is one-way and adds only | not found | per tax year, free to import and preview: Newbie $49, Hodler $99, Trader from $199 [snippet; a third-party site quotes other prices] |
| CoinTracker | US-heavy retail investors | portfolio and tax reports | "500+ wallets and exchanges" by API or CSV [3rd-party] | a chat assistant over portfolio data [snippet]; a competitor blog says it has a read-only MCP server (unverified) | one free plan and six paid plans by transaction count [snippet]; a third-party list gives $59 to $1,999 |
| CoinLedger | US-first filers | Form 8949, income and gains reports, an **audit-trail report**, error reconciliation for missing cost basis, TurboTax and similar integrations | read-only API, exchange CSV, custom CSV, wallet address | not found | one-time per report: Portfolio Tracking $0, Hobbyist $49 (100 tx), Investor $99 (1,000), Pro $199+ (3,000+); 14-day refund |
| CoinStats | multi-wallet DeFi holders | P&L, **Fees Paid Analyser**, wallet analyser, alerts, heatmap | exchange connections, 120+ chains, "read-only" claim | "AI agent", "AI Deep Research", "AI Backtesting", "AI Bull Market Price" | Basic free (10 portfolios, 20,000 tx, 10 daily syncs); Premium $13.99 a month; Degen unlisted; Team "contact" |

- **Better than FillScore (all four):** tax forms and cost basis, connector breadth, brand, consumer polish. CoinStats and CoinTracker have an AI question-and-answer surface.
- **FillScore does that they do not (not found on pages read):** benchmark fills against public trades for spread, impact, timing and unfilled cost; grade fees against the account's real tier; signed evidence packs; scoped API keys; webhooks. Their "fees" views are cost accounting, not a benchmark.
- **Lessons:** (1) pay-for-the-output pricing with a free preview is familiar to this audience; (2) CoinLedger's reconciliation flow, which says what is missing and why, matches our "insufficient data" rule; (3) CoinStats' public numeric caps (portfolios, transactions, daily syncs) are the model for a free tier shown as a usage meter; (4) the "AI Bull Market Price" and "AI Backtesting" features cross our no-prediction line and are the opposite stance.
- **Sources:** https://coinledger.io/pricing ; https://coinstats.app/pricing/ ; https://coinstats.app/ ; https://koinly.io/pricing/ (403, snippet) ; https://www.cointracker.io/pricing (403, snippet) ; https://support.koinly.io/en/articles/9489972-how-do-i-add-transactions (snippet).

## 3. Trading journals

| Product | Target user | Core features | Data sources | AI use | Pricing (public) |
|---|---|---|---|---|---|
| Tradervue | equity, futures, forex day traders | reports, journal, exit analysis, MFE/MAE, commissions and fees (Gold), trade sharing | 80+ platform integrations; Excel template; **no crypto auto-import** [3rd-party] | not found | Silver $29.95 a month, Gold $49.95 |
| Edgewonk | discretionary forex, futures, stock, crypto traders | tags, setups, mistake tracking, MAE/MFE, commissions and fees, psychology tools, "edge finder" weekly scan | MT4/MT5, Interactive Brokers, Excel; a crypto-exchange import list (auto-sync status unclear) | none stated | $197 a year or $35 a month, all features |
| TraderSync | day and swing traders | analytics, replay, MFE/MAE, options detection | 700+ brokers [3rd-party]; crypto not confirmed | "Cypher" assistant with message quotas (reviews disagree) | $29.95 / $49.95 / $79.95 a month [3rd-party; official page 403] |
| TradeZella | retail and prop traders | auto-journal from fills, replay, spread and swap cost, Spaces (rooms), Mentor Mode | 500+ brokers; Bybit by API key, Coinbase by CSV | Zella AI chat, auto-tagger, trade-review agents, plain-English backtests, credits per tier | Essential $35 a month, Pro $59 (up to 50 accounts) |

- **Better than FillScore:** journal workflow, behavioural analytics, replay, community and mentor features, broad broker lists.
- **FillScore does that they do not:** automated, benchmarked slippage and impact from public trades. TradeZella's own crypto guide (2026-04-29) tells users to log planned against actual fill **by hand**, which supports the wedge. Edgewonk's and Tradervue's MAE/MFE and exit analysis describe the trader's decisions against the trade's own price path, not execution cost against the market.
- **Lessons:** (1) fee analysis is a paid feature at Tradervue; FillScore keeps it free as the wedge; (2) per-session report cards are a format traders accept, in the past tense; (3) a coach or accountant needs a read-only share link, not a social network; (4) tiering AI by message quota is a standard way to bound LLM cost; (5) avoid the Tiltmeter and edge-finder style, which drifts into behavioural advice.
- **Sources:** https://www.tradervue.com/site/pricing/ ; https://edgewonk.com/pricing ; https://edgewonk.com/import ; https://www.tradezella.com/pricing ; https://www.tradezella.com/blog/crypto-trading-journal ; https://daytradingtoolkit.com/trading-tools-tutorials/tradersync-pricing-explained (2026-11-18).

## 4. Exchange-side tools and API facts

| | Binance | Bybit | OKX |
|---|---|---|---|
| Fills | `GET /api/v3/myTrades`, per symbol, window at most 24 h, limit 1,000, weight 20 | `GET /v5/execution/list`, 7-day window, limit 100, cursor | `GET /api/v5/trade/fills` (3 days) and `fills-history` (3 months), limit 100 |
| Orders | `GET /api/v3/allOrders`, 24 h window | `GET /v5/order/history`, 7 days per query | `orders-history` (7 days), `orders-history-archive` (3 months); cancelled unfilled orders kept 2 h |
| Fee data | `GET /api/v3/account/commission` (maker, taker, discount per symbol) | `GET /v5/account/fee-rate`; `execFee`, `feeRate` on each fill | `GET /api/v5/account/trade-fee`; `fee`, `feeCcy`, `feeRate` on each fill |
| Rate limits | per IP; 429 then 418 bans of 2 minutes to 3 days | 600 per 5 s per IP; per UID 50 per s on history | per UID, for example 10 per 2 s on `fills-history` |
| Read-only key | permission flags; read-only keys read these routes | `readOnly` flag on key info | key types Read, Trade, Withdraw |
| Public tier table | Regular to VIP 9; volume **and** BNB balance from VIP 1; 25% off when fees are paid in BNB | by assets **or** volume; refreshed 07:00 UTC | by assets or volume; refreshed daily (16:00 UTC conversion) |
| Per-user execution report | not found | an aggregate marketing claim (Q1 2026 press release, own simulation) | not found |

Facts that shape the product: history windows are short and per symbol or per window, so ingestion must paginate by time and symbol; OKX exposes only three months of fills, so older history needs a stored snapshot or a user CSV; a user's own tier sits behind login and tiers refresh daily at different UTC times, so a past fill must be compared with the tier in force that day, which needs a stored tier history; Bybit's published slippage includes liquidity that standard order-book APIs do not show, a completeness caveat for any benchmark.

**MiCA Article 78** (ESMA single rulebook, read 2026-12-15): a crypto-asset service provider executing orders for clients must take "all necessary steps to obtain, while executing orders, the best possible result" considering price, costs, speed, likelihood of execution and other factors, must have an execution policy and must give clients information on it. The duty sits on the provider, not on a trader. A third-party audit can serve a client or an analyst; it does not discharge the provider's duty, and FillScore copy must not claim MiCA compliance. A trade-press claim that enforcement began on 2026-07-01 was not verified against an official source.

Sources: https://developers.binance.com/docs/binance-spot-api-docs/rest-api/account-endpoints ; https://www.binance.com/en/fee/schedule ; https://bybit-exchange.github.io/docs/v5/order/execution ; https://bybit-exchange.github.io/docs/v5/account/fee-rate ; https://www.bybit.com/en/help-center/article/Trading-Fee-Structure ; https://app.okx.com/docs-v5/en/ (mirror of the official docs; www.okx.com timed out) ; https://www.esma.europa.eu/publications-and-data/interactive-single-rulebook/mica/article-78-execution-orders-crypto-assets . OKX rates: not found.

## 5. SaaS patterns from Stripe, Linear, Plausible, PostHog

- **Stripe (https://docs.stripe.com/keys, /webhooks, /api/idempotent_requests):** key type visible from its prefix; restricted keys with a permission summary; the secret shown once; rotation with an expiry grace (up to 7 days) and per-key request logs used to decide when to expire; webhook signature `t=` and `v1=` over `timestamp.body` with a 5-minute tolerance and several `v1` entries during a roll; a deliveries tab with a status per attempt and a manual resend; an `Idempotency-Key` header kept 24 h. **FillScore already has:** the key format, hashing, a 100-request log per key, the same signature scheme, a delivery log, idempotency keys. **Missing:** a rotation grace for API keys, a manual resend, a permission summary before key creation.
- **Linear (https://linear.app/changelog, /pricing, /docs/start-guide):** a demo workspace first; a dated changelog with area tags; free-tier caps and API rate limits shown in the pricing table; audit log gated to Enterprise. Keyboard-first and a public roadmap: not found. **Lesson:** FillScore's demo accounts are the first screen; tag changelog entries with the metric or version they touch.
- **Plausible (https://plausible.io/data-policy, /docs/shared-links):** no cookies, no raw IP stored, a stated retention rule, shared links with an optional password and a segment limit, open pricing, an MCP call limit published per plan. **Lesson:** a published data and retention statement; a share link with an expiry.
- **PostHog (https://posthog.com/pricing, /docs/session-replay/privacy):** usage-based pricing with a monthly free tier and per-product caps; emails at 80% and 100% of a limit; masking at the edge before data is stored; activity logs per item. **Lesson:** a usage meter with a soft-limit email; publish example bills ("300 fills a month is free").

## 6. Demand signal (indirect)

- **Retail cost measurement:** TradeZella's crypto journal guide (2026-04-29) describes logging planned against actual fill by hand; Kraken Learn says most platforms do not show exact post-trade slippage [snippet]; a Cointelegraph op-ed (2026-03-20) argues crypto trading costs are hard to see and calls for TCA; a QuestDB recipe shows developers writing per-fill slippage SQL. **No direct forum thread was found.**
- **Developers and exports:** a Koinly community thread (2025-05-21) reports Binance API sync leaving transactions missing and support suggesting CSV; the CoinTracker feedback board asks for native Binance CSV; CoinTracking's FAQ says Binance allows six CSV exports a month [snippet]; a ccxt issue reports `fetchMyTrades` returning about three weeks of data [snippet]. A Hacker News comment about avoiding sharing keys with tax software is **unverified** (author page only).
- **Exchange or broker staff:** **not found** as direct requests. Voices on the supply side: a Paxos blog (2026-04-15) says firms must prove best execution and calls for an independent multi-venue benchmark and continuous auditable reporting; the Cointelegraph op-ed says ESMA's standards extended best execution to crypto without prescribing metrics; OKX publishes a best-execution policy for the EEA. A 2026 hedge-fund survey snippet reports only 4.5% of respondents trade crypto (not read in full), a counter-signal for the fund persona.
- **Small funds and prop desks:** **direct requests not found.** Supply-side signals: CoinTracking Corporate (user permissions, listed from about 1,799 USD a year for three accounts [snippet]), CoinStats Team (contact for pricing), TradeZella Pro (up to 50 accounts, Spaces, Mentor Mode), two journal tools with team roles.

## 7. Gap table: feature by product

Marks: **Y** found on a page read; **-** not found on pages read; **n/a** not applicable (a different kind of product); **?** unclear or unverified. FillScore column is the product as it is on 2026-12-15 (`docs/SRS.md`).

| Feature | FillScore | Talos | Kaiko | CoinRoutes | TT / Abel Noser | BestX | Koinly | CoinTracker | CoinLedger | CoinStats | Tradervue | Edgewonk | TraderSync | TradeZella |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Benchmarks past fills against public trades | Y | Y (own flow) | data only | Y (own flow) | Y (own flow) | Y (2022) | - | - | - | - | - | - | - | - |
| Works from a read-only key, no order flow through the vendor | Y | - | n/a | - | - | - | Y | Y [3rd] | Y | Y (claim) | broker sync | file or sync | broker sync | Y (Bybit) |
| Free to use | Y | - | - | - | - | - | preview | free plan | tracker only | Y (capped) | - | - | ? | - |
| Fee paid against the account's real tier | Y | ? | n/a | ? | ? | ? | - | - | - | cost view | - | fee field | ? | fee field |
| Letter grade or single score a trader reads | Y | - | n/a | - | ? | - | - | - | - | - | - | - | - | - |
| AI explanation with numbers owned by code | Y | - | - | - | chat [blog] | - | - | chat [snippet] | - | AI agents | - | - | Y [3rd] | Y |
| MCP server for AI clients | Y | - | - | - | - | - | - | ? (claim) | - | - | - | - | - | - |
| HTTP API with scoped keys | Y | ? | data API | ? | integrations | - | - | - | - | - | - | - | - | - |
| Signed webhooks and delivery log | Y | - | - | - | - | - | - | - | - | - | - | - | - | - |
| Signed, verifiable evidence export | Y | - | - | MiCA reports | audit-ready | - | - | - | audit trail | - | - | - | - | - |
| Tax forms and cost basis | - | n/a | n/a | n/a | n/a | n/a | Y | Y | Y | partial | n/a | n/a | n/a | n/a |
| Journal with tags and notes | notes only | - | n/a | - | - | - | - | - | - | - | Y | Y | Y | Y |
| Peer benchmarking | - | ? | n/a | - | Y | ? | - | - | - | - | - | - | - | - |
| Pre-trade cost forecast | never | Y | - | Y | Y | planned | - | - | - | AI prediction | - | - | - | AI backtests |
| Shareable read-only report | share card (demo) | - | - | - | - | - | - | - | - | - | Y | - | via X [3rd] | Y (Spaces) |
| Team or workspace roles | - | ? | ? | ? | ? | ? | accountant | - | - | Team | mentors | - | - | Y |
| Per-user execution report from the exchange itself | n/a | - | - | - | - | - | - | - | - | - | - | - | - | - |

Reading the table: the cell FillScore alone fills is "benchmark of a self-supplied, read-only account against public trades, with a grade, at no price". Tools that ask for a read-only key are tax trackers and journals; tools that benchmark against the market are institutional and need order flow through the vendor. Teams, peer benchmarks, tax forms and a journal are things FillScore does not do.

## 8. Top five lessons

1. **Show the benchmark and keep its inputs (Talos, Kaiko, BestX, CoinRoutes).** Vendors publish the benchmark definition and sell a "record of the market at the moment of execution". FillScore stores `marketDataRefs` with each measurement; surface them as a per-order "benchmark record" and say which venue set the benchmark is (one venue, Binance spot).
2. **Say what is missing and why (CoinLedger reconciliation, Koinly sync gaps, exchange history windows).** Every report should open with coverage: fills imported, window, symbols, venues not measured, and the reason for each gap. Binance returns 24-hour windows per symbol, Bybit 7 days, OKX three months of fills.
3. **Borrow Stripe's key and webhook operations, and PostHog's usage meter.** A rotation grace for API keys, a manual webhook resend, a permission summary before a key is made, and a usage meter with 80% and 100% notices, using public numeric caps (CoinStats, Linear).
4. **Offer a path for people who will not share keys, and a share link for the people they work with.** CSV problems recur in tracker forums; Plausible and Tradervue show expiring, redacted share links; a coach or an accountant needs read-only, not a social feed.
5. **Keep AI to explanation over code-owned numbers and keep "past only" as the position.** Assistants over computed analytics are accepted (Trading Technologies, CoinTracker); the forward-looking and behavioural features (CoinStats price prediction and backtests, Edgewonk's Tiltmeter) are where FillScore must not go. Pre-trade vendors sell forecasts; FillScore sells an audit.

Open gap the research found and the product does not yet cover: **tier history.** Public tier tables refresh daily at different UTC times and a user's tier sits behind login, so a past fee check needs the tier in force that day.
