/** Hand fixtures for the app Home tests and the lab's browser checks (answers shaped like the served `/audit/*` bodies). */

// The figures of the e2e "rebuilt demo": 5 orders, 3 measured.
//   total $15.00 = fees $30.00 + unfilled (modelled) $3.50 + execution -$18.50 (better than the market): 30 + 3.5 - 18.5 = 15
//   total 4.2857 bps prints "4.3 bps"; fees 8.5714 bps prints "8.6 bps"
export const STRIP = { totalUsd: 15, segments: [{ key: 'execution', usd: -18.5, share: 0, below: 0.5522388059701493 }, { key: 'missed', usd: 3.5, share: 0.1044776119402985, below: 0 }, { key: 'fees', usd: 30, share: 0.8955223880597015, below: 0 }] }
export const ORDERS = {
  available: true, orders: { total: 5, filled: 3 },
  shortfall: { n: 3, unmeasured: 1, totals: { total: { usd: 15, bps: 4.285714285714286, n: 3 }, fees: { usd: 30, bps: 8.571428571428571, n: 3 } } },
  unfilledCost: { usd: 3.5, count: 1, measured: 1 }, strip: STRIP,
}
// the axis is what GET /audit/cost-by-day serves (services/dayAxis.ts): one total of 15 gives step 5 and the ticks 0, 5, 10, 15
export const AXIS = { min: 0, max: 15, step: 5, ticks: [{ usd: 0, text: '$0' }, { usd: 5, text: '$5' }, { usd: 10, text: '$10' }, { usd: 15, text: '$15' }] }
export const DAYS = { available: true, window: null, axis: AXIS, days: [{ day: '2024-01-15', index: null, orders: 5, totalUsd: 15, feesUsd: 30, unfilledUsd: 3.5, executionUsd: -18.5 }] }
export const SCORE = { dataSource: 'synthetic-demo', exchange: 'binance', fillGrade: 'D', avgFillScore: 59.5, period: { start: '2024-01-15T14:00:00.000Z', end: '2024-01-15T14:00:00.000Z' }, totalTrades: 3 }
export const COVERAGE = { dataSource: 'synthetic-demo', fillsImported: 3, window: { first: '2024-01-15T14:00:00.500Z', last: '2024-01-15T14:00:00.500Z' }, symbols: ['BTCUSDT'], venues: [{ exchange: 'binance', fills: 3, status: 'demo fills, measured in an offline build' }], measurement: { state: 'not-computed', notMeasured: [], awaiting: null, measuredSharePct: null, note: 'Not computed for this data: the demo fills were measured in an offline build, and no per-fill measurement is stored.' }, historyLimits: [] }
/** The stored v2 run of a demo account (shape of `/audit/v2`; composite 92.5 is a hand value, grade A, band 90 to 95). */
export const V2 = { gradeScope: 'whole-history', window: null, label: 'v2 (measured)', scoringVersion: 'v2.3.0', result: { band: [90, 95], composite: 92.5, grade: 'A', fills: 3, orders: 5, reason: null }, demo: { dataSource: 'synthetic-demo' } }
export const EXC ={ items: [], total: 0, checked: 3, skipped: 1, thresholds: null, note: "Insufficient data: fewer than 20 measured orders, so no order is compared with the account's own distribution.", listed: 0, offset: 0, limit: 20, reviewCounts: { open: 0, reviewed: 0, dismissed: 0 } }
