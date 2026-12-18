# Design v7: "Powers of Ten for one trade"

Written 2026-12-18, before any code, from the order of that date. Deepanshu rejected the three v6 directions as template-like. This concept
replaces them with one idea, built as a vertical slice behind two review gates. Nothing here changes a production page. Everything lives
under `/design-lab/v7` and answers 404 in a production build.

## 1. The idea in my own words

In 1977 Charles and Ray Eames made *Powers of Ten*. It starts with a picnic blanket. Every ten seconds the camera pulls back by a power of
ten until it shows the whole universe, then it falls back in until it reaches a hand and then a cell. The film never cuts. The scale
is the only thing that changes, and a number in the corner says where you are.

FillScore does the same thing with one trade. A trader's fill is a point so small that nobody can see it. It sits inside a second, inside a
minute, inside an hour, inside a day of Bitcoin trading with about two million public prints. The page starts at the day, where the fill is
one dot in a field. As the visitor scrolls, the camera falls in: 24 h, 1 h, 1 min, 10 s, 1 s. At the bottom the fill stops being a dot and
becomes a measurement: the price the market was quoting, the price the trader got, and the distance between them. Then time runs forward
and the market answers: what the price did one second, fifteen seconds, one minute and five minutes after. Then the camera leaves again,
past the day, to the month, and the day turns into one bar of the account's own cost chart.

The idea carries the product claim without a sentence of marketing. Execution quality is a question about scale. A cost of 0.76 bps cannot
be seen on a day chart and it cannot be understood without one. FillScore is the instrument that lets you hold both.

## 2. What is on screen, act by act

**Act 1, the day.** One real day of Binance BTCUSDT public prints fills the screen as a field. One point in it is the user's fill. The
headline is concrete and claims only what the data supports: "Your exchange shows the fee. This shows what the fill cost." A permanent
"Open the app" link sits at the right end of the timecode ruler. The bottom cue reads "Scroll to zoom from one day to one fill".

**Act 2, the zoom.** The levels are 24 h, 1 h, 1 min, 10 s and 1 s. At every level the price axis rescales to that window's own range, so
the market always fills the frame. The two wide levels (24 h, 1 h) draw density: for every time-and-price cell, the count and the volume,
split by aggressor side, drawn as a heat field. From 1 min down, each print is drawn as itself, at its true time and its true price. A print
is never moved off its real price for effect. Between levels the two layers cross-fade while the camera moves.

**Act 3, the second.** In the last second before the fill the picture holds five things: the last buyer-initiated print, the last
seller-initiated print, the mid between them (FillScore's quote rule, SRS 5.1), the fill, and one caliper bracket from the mid to the fill. The
bracket is labelled with the effective cost in bps and in dollars.

**Act 4, the minutes after.** At +1, +15, +60 and +300 seconds the later mid appears as a split point on the bracket. Mid to later mid is price
impact. Later mid to fill is realized spread. The two always add to the effective cost (SRS 5.2, the identity is checked by the measurement
code for every fill and horizon). The drawing uses a signed axis. The total stays fixed in length. The split point can fall outside the
bracket when the two parts have opposite signs, because then one part is larger than the total and the other is negative. The picture shows
"effective = realized + impact" as lengths, so a reader can see the identity without trusting a sentence.

**Act 6 (preview, the end of the slice).** The zoom reverses past 24 h to the month. The day becomes one bar of the demo account's real
cost-by-day chart, on the same time axis. (Act 5 is not in the slice; it is reserved for the order level, the whole parent order and its
shortfall. It is listed in `JUDGING.md` as not built.)

## 3. Rules the build must keep

1. **Every figure comes from a committed manifest** that the repo's own measurement code produced offline. The browser plots points and
   prints values that were served to it. It never computes a figure. No count-up and no rolling number.
2. **Provenance on every frame:** "Synthetic trader, real Binance prints of 2024-01-03" (the date comes from the manifest).
3. **No scroll snap and no wheel hijacking.** Pinned sections use dwell plateaus: a piecewise map from scroll progress to camera
   position, where part of each segment moves the camera and part holds it still. The visitor can always scroll away.
4. **The timecode ruler is navigation:** 24h, 1h, 1m, 10s, 1s, +5m, month. It is clickable, steppable with the arrow keys, and on phones it
   is a thumb bar at the bottom.
5. **A print is never moved off its real price.** Price axis scaling changes the window, not the data.
6. **Correlation, never causation.** Impact is a mid that moved with the trade. Copy says "coincided with".
7. **Past tense, no advice.** The page reports what one fill cost. It never says what to do next.
8. **Banned:** Inter; a floating dashboard mockup; a headline-left, card-right hero; two-button hero rows; neon glow or bloom;
   purple-blue gradients; emerald-and-red; pill badges above headlines; fade-up on every block.
9. **Fallbacks are real pages.** No WebGL: the gate frames as an image sequence. Reduced motion: captioned stills stepped by click or arrow
   key. Every level has a DOM text equivalent (screen readers, search, no-script).
10. **Libraries and fonts:** version and licence are recorded in `THIRD_PARTY_LICENSES.md` before first use. Fonts are OFL or free for
    commercial use and are listed for Deepanshu's approval.

## 4. The data contract

Source: Binance spot aggTrades for BTCUSDT from `data.binance.vision`, checked against Binance's own `.CHECKSUM` file. The trader is
synthetic (the `demo-moderate` account); the prints are real. Frames say so.

Offline, `ml-service/design_v7/` turns the day into small binary tiles and one manifest:

| Tile | Content | Used by |
|---|---|---|
| `day24h` | density cells, counts and volume by aggressor side | Act 1, 24 h |
| `hour1h` | density cells, counts and volume by aggressor side | 1 h |
| `prints1min`, `prints10s` | raw prints at true time and price | 1 min, 10 s, 1 s |
| `act34` | raw prints from t - 5 s to t + 300 s | Acts 3 and 4 |
| `month` | cost-by-day values of the demo account | Act 6 |

Prints are quantized as delta-encoded time, price relative to a reference in ticks, aggressor side and a size bucket. The manifest holds a
sha256 for every file, the source file with its checksum, and the order's figures: mid, effective half-spread, realized spread and price
impact at 1, 15, 60 and 300 s, in bps and in dollars. They are computed with `ml-service/measure/` and checked against the
`fillscore-metrics` package. Budget: 1.5 MB in all, the 24 h level at most 300 KB, levels loaded one at a time.

## 5. What "the fill" is

The chosen order (`docs/design/v7/ORDER.md`) filled in two pieces at the same millisecond, 0.00049 and 0.003751 BTC. The slice draws the
order's single average fill price (quantity-weighted) as the one fill, and says so. Effective half-spread is linear in the price, so the
order figure equals the quantity-weighted mean of the two per-fill figures. A test pins that.

## 6. Headline check

"Your exchange shows the fee." Binance's fill list shows the commission of each fill. True.
"This shows what the fill cost." The slice shows the cost of the fill against the mid at the time, and against the later mid. True for the
figures in the manifest. The sentence does not claim that the cost was avoidable, and it does not compare with other traders. For this
order the fee is 10 bps and the effective half-spread is 0.76 bps; the copy never implies that the spread cost is the larger one.

## 7. Out of scope

Production pages, scoring changes, new measurement methods, any live data fetch from the browser, any LLM text, any number written by hand.
