## 2026-12-03

- Home of a signed-in account without measured orders shows a setup checklist: connect a read-only key, first sync finished, first measured order, first signed report, and an optional check of an exchange export. Each step's state comes from the server.
- A signed-in account can open the sample data (a synthetic trader, real prices). A banner on every page says so, and a link goes back to the account's own data. The two accounts' figures are never shown together.
- Period picker with a comparison against the previous period of the same length; cost per day on Costs.
- Fills: a column "Against public trades" gives each fill's price against the public price at its second, with the coverage and the rule printed beside it.
- Flagged orders count every flagged order and list them in pages with Show more.
- The public score card has one served source for its title, its card, its image and its share text.
- The sample file check reads recorded public trades, and each refusal is worded on its own.

## 2026-12-02

- Demo figures are fetched once per demo account on the server, so visitors do not share one rate limit.
- AI review: the demo's Benchmark card says it is not available, and the recorded text sits behind a control.
- Fills and AI review show a loading state until their data arrives; a loading state is never read as a measurement.
- Dependency updates on all three services, with the security fixes they carried.

## 2026-11-26

- Binance's rate-limit pause is stored, so a restart does not send requests while Binance is refusing them.
- Check an exchange export: a drop zone, tiles and a table.
- The order receipt opens as a side sheet with the chart of public trades beside it.
- AI review opens demo accounts on the recorded run.

## 2026-11-24 to 2026-11-25

- Design v5: a left sidebar of nine sections, one page header on every page, white cards on a grey ground, and a provenance banner on every page that does not show the account's own data.
- Not-computed states became designed states: fee pending, receipt reasons, and plain reasons for a file row without a public price.
- The earlier overview, month tape, patterns and large-trade views were removed.

## Earlier

- Measured scoring (versions below), the cost against the modelled cost of the hour before, signed reports that can be checked in the browser, personal read-only API keys for the MCP server, and the account export and deletion.
