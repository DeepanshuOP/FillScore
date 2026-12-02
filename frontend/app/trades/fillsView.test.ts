import { describe, expect, it } from 'vitest'
import { FILLS_TITLE, PENDING_HIDDEN, feeCell, fillsColumns, fillsCountLine, fillsDescription, fillsPendingTiles, fillsTiles, hiddenMeasures, notComputedLine, pageRangeLine, priceCell, priceDecimalsBySymbol, roleWord, shareLabel, sideWord, sizeCell, type FillMeasures } from './fillsView'

// A2 (orders of 2026-11-23): the Fills page. A column whose every loaded row is not computed is hidden and one line says
// which measures are not computed and why. A column with any computed value keeps its per-cell states.
const none: FillMeasures = { slippageBps: null, fillScore: null, fillGrade: null }

describe('Fills wording', () => {
  it('heading and count line say fills, not executions', () => {
    expect(FILLS_TITLE).toBe('Fills')
    expect(fillsCountLine(721, 'Binance')).toBe('721 fills on Binance')
    expect(fillsCountLine(1, 'Binance')).toBe('1 fill on Binance')
  })
})

describe('hiddenMeasures', () => {
  it('demo data: every row not computed hides slippage, score, grade and the average score tile', () => {
    expect(hiddenMeasures([none, none, none])).toEqual({ slippage: true, score: true, grade: true })
  })
  it('one computed value keeps its column (hand case: 1 of 3 rows has a score 80, slippage 1.5, grade B)', () => {
    const one: FillMeasures = { slippageBps: 1.5, fillScore: 80, fillGrade: 'B' }
    expect(hiddenMeasures([none, one, none])).toEqual({ slippage: false, score: false, grade: false })
  })
  it('each column is judged alone (slippage computed, score and grade not; a stored 0 is a measurement)', () => {
    expect(hiddenMeasures([{ ...none, slippageBps: 0 }, none])).toEqual({ slippage: false, score: true, grade: true })
  })
  it('nothing loaded says nothing: no column is hidden for an empty list', () => {
    expect(hiddenMeasures([])).toEqual({ slippage: false, score: false, grade: false })
  })
})

describe('notComputedLine', () => {
  const all = { slippage: true, score: true, grade: true }
  // design v5 (D8 class (a), PROPOSAL §4 row 1), changed deliberately: an account without v1 per-fill measures (v1Computed false,
  // audit.ts:139-142) gets no sentence; the columns are not drawn. The intent, never a zero standing in for a missing value, is kept.
  it('v1Computed false: no sentence at all (the columns are left out instead)', () => {
    expect(notComputedLine(all, false)).toBeNull()
  })
  it('names the measures when the account does carry v1 fields but no loaded fill has a value', () => {
    expect(notComputedLine(all, true)).toBe('Not computed for this data: slippage, score, grade and the average score. No loaded fill carries a value for them.')
  })
  it('a single hidden measure is named alone; the average score goes with the score only', () => {
    expect(notComputedLine({ slippage: false, score: false, grade: true }, true))
      .toBe('Not computed for this data: grade. No loaded fill carries a value for it.')
    expect(notComputedLine({ slippage: true, score: true, grade: false }, true))
      .toBe('Not computed for this data: slippage, score and the average score. No loaded fill carries a value for them.')
  })
  it('nothing hidden: no line', () => {
    expect(notComputedLine({ slippage: false, score: false, grade: false }, false)).toBeNull()
  })
})

describe('fillsColumns', () => {
  // v5 (orders of 2026-11-26, step 3), changed deliberately: no row-number column, no venue column (one venue is in the sentence under the
  // title), the size is a column, the order's liquidity role reads "Maker or taker". The intent, time in UTC and the not-computed measure
  // columns left out for accounts without them, is kept.
  it('full table: time in UTC, symbol in full, the measure columns in their places', () => {
    expect(fillsColumns({ slippage: false, score: false, grade: false })).toEqual(
      ['Time (UTC)', 'Symbol', 'Side', 'Price', 'Size', 'Notional', 'Fee (published rate)', 'Slippage', 'Maker or taker', 'Score', 'Grade'])
  })
  it('demo data: the three measure columns are gone', () => {
    expect(fillsColumns({ slippage: true, score: true, grade: true }))
      .toEqual(['Time (UTC)', 'Symbol', 'Side', 'Price', 'Size', 'Notional', 'Fee (published rate)', 'Maker or taker'])
  })
})

// Design v5 step 3: the Fills page's cards and cells. Hand values (the demo-moderate fixture, served by /audit/score `current` and
// /audit/orders-summary `strip`): 607 fills in 245 orders; maker ratio 0.7380560131795717 -> 73.8 -> "74%"; notional 41976.3020666491 ->
// "$41,976.30"; fees 41.97630206664916 -> "$41.98". A share under 10% takes one decimal: 0.045 -> 4.5 -> "4.5%"; 0.0996 -> 9.96 -> one
// decimal would read 10.0, so "10%"; 0 -> "0.0%".
describe('shareLabel', () => {
  it('integer percent, one decimal under 10%', () => {
    expect(shareLabel(0.7380560131795717)).toBe('74%')
    expect(shareLabel(0.045)).toBe('4.5%')
    expect(shareLabel(0.0996)).toBe('10%')
    expect(shareLabel(0)).toBe('0.0%')
    expect(shareLabel(1)).toBe('100%')
  })
  it('a missing share is not computed, never 0%', () => {
    expect(shareLabel(null)).toBe('not computed')
  })
})

describe('fillsTiles', () => {
  const audit = { current: { fills: 607, orders: 245, notionalUsd: 41976.3020666491, makerRatio: 0.7380560131795717 } }
  const orders = { available: true, shortfall: { n: 245, unmeasured: 0, totals: { total: { usd: 52.0785604695634, bps: 11.7, n: 245 }, fees: { usd: 41.97630206664916, bps: 9.3, n: 245 } } } }
  it('four cards: fills, maker share, notional, fees at the published rate (demo)', () => {
    expect(fillsTiles(audit, orders, true)).toEqual([
      { id: 'fills', label: 'Fills', value: '607', sub: 'in 245 orders' },
      { id: 'maker', label: 'Maker share', value: '74%', sub: 'of fills added liquidity' },
      { id: 'notional', label: 'Notional', value: '$41,976.30', sub: 'of all fills' },
      { id: 'fees', label: 'Fees (published rate)', value: '$41.98', sub: 'not independently measured' },
    ])
  })
  it('a figure the server did not send reads in words, never 0', () => {
    const t = fillsTiles({ current: { fills: 3, orders: 1, notionalUsd: null, makerRatio: null } }, null, false)
    expect(t.find((x) => x.id === 'notional')?.value).toBe('not computed')
    expect(t.find((x) => x.id === 'maker')?.value).toBe('not computed')
    expect(t.find((x) => x.id === 'fees')?.value).toBe('insufficient data')
  })
  it('one order reads "order", not "orders"', () => {
    expect(fillsTiles({ current: { fills: 1, orders: 1, notionalUsd: 10, makerRatio: 1 } }, orders, true)[0].sub).toBe('in 1 order')
  })
})

// Cells. Side is plain words; the liquidity role a small sentence-case word; a fee is money style (2 decimals, "<$0.01" with its exact
// value in the title); a price has the decimals of its symbol, taken from the stored prices, never fewer than 2 (the symbol's tick size is
// not stored, as for the receipt chart): ETHUSDT 2305.14 -> 2; SOLUSDT 105.01 (stored as 105.0100) -> 2; a 0.00001234 price -> 8.
describe('fill cells', () => {
  it('side and role words', () => {
    expect(sideWord('BUY')).toBe('Buy')
    expect(sideWord('SELL')).toBe('Sell')
    expect(roleWord(true)).toBe('Maker')
    expect(roleWord(false)).toBe('Taker')
  })
  it('fee: money style; below a cent reads <$0.01 with the exact value; no fee reads not computed', () => {
    expect(feeCell(0.0754131903013887)).toEqual({ text: '$0.08', title: null })
    // 0.0041 rounds to 0.00 at 2 decimals (0.0091 would round to 0.01, which is a shown cent, not "<$0.01"); toPrecision(4) of 0.0041 is 0.004100
    expect(feeCell(0.0091)).toEqual({ text: '$0.01', title: null })
    expect(feeCell(0.0041)).toEqual({ text: '<$0.01', title: 'Exactly $0.004100' })
    expect(feeCell(null)).toEqual({ text: 'not computed', title: null })
  })
  it('price decimals per symbol, at least 2', () => {
    const d = priceDecimalsBySymbol([{ symbol: 'ETHUSDT', executionPrice: 2305.14 }, { symbol: 'ETHUSDT', executionPrice: 2305.3 }, { symbol: 'SOLUSDT', executionPrice: 105.01 },
      { symbol: 'BTCUSDT', executionPrice: 42000 }, { symbol: 'PEPEUSDT', executionPrice: 0.00001234 }])
    expect(d).toEqual({ ETHUSDT: 2, SOLUSDT: 2, BTCUSDT: 2, PEPEUSDT: 8 })
    expect(priceCell(2305.14, d.ETHUSDT)).toBe('2,305.14')
    expect(priceCell(42000, d.BTCUSDT)).toBe('42,000.00')
    expect(priceCell(0.00001234, d.PEPEUSDT)).toBe('0.00001234')
    expect(priceCell(null, 2)).toBeNull()
  })
  it('size: up to 8 decimals, trailing zeros trimmed', () => {
    expect(sizeCell(0.03271523217738996)).toBe('0.03271523')
    expect(sizeCell(0.5)).toBe('0.5')
    expect(sizeCell(2)).toBe('2')
  })
})

// Orders of 2026-12-03, step 1: loading is not a measurement. Before the first answer the page states no count, no range and no "not computed".
describe('before the data has arrived', () => {
  it('the header sentence names no count and no venue until the first page of fills is in', () => {
    expect(fillsDescription(false, 0, 'All exchanges')).toBe('Each execution with its price, size and fee.')
    expect(fillsDescription(true, 721, 'Binance Spot')).toBe('Each execution with its price, size and fee. 721 fills on Binance Spot.')
  })
  it('a loaded account with no fills still says "0 fills": that is a finding, and the data is in', () => {
    expect(fillsDescription(true, 0, 'All exchanges')).toBe('Each execution with its price, size and fee. 0 fills on All exchanges.')
  })
  it('the measure columns stay out of the header until the rows are in (what the loaded data hides is not yet known)', () => {
    expect(PENDING_HIDDEN).toEqual({ slippage: true, score: true, grade: true })
    expect(fillsColumns(PENDING_HIDDEN, true)).toEqual(['Time (UTC)', 'Symbol', 'Side', 'Price', 'Size', 'Notional', 'Fee (published rate)', 'Maker or taker'])
  })
  it('the four tiles are there with their labels and no figure or finding', () => {
    expect(fillsPendingTiles(true).map((t) => t.label)).toEqual(['Fills', 'Maker share', 'Notional', 'Fees (published rate)'])
    expect(fillsPendingTiles(false).map((t) => t.label)).toEqual(['Fills', 'Maker share', 'Notional', 'Fees'])
  })
  it('the page range reads from the first fill to the last of the page, and says nothing for an empty list', () => {
    // hand case: page 2 of 721 at 50 a page -> 51 to 100; the last page (15) -> 701 to 721
    expect(pageRangeLine(2, 721, 50)).toBe('Showing 51 to 100 of 721')
    expect(pageRangeLine(15, 721, 50)).toBe('Showing 701 to 721 of 721')
    expect(pageRangeLine(1, 0, 50)).toBeNull()
  })
})
