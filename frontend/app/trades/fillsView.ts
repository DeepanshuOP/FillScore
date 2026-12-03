/**
 * The Fills page's view rules (orders of 2026-11-23, A2). Pure, so the rules are tested without a browser.
 *
 * A column whose every loaded row is not computed is hidden, and one line under the count says which measures are not
 * computed and why. A column with any computed value stays, and its empty cells keep their ValueState.
 */
import { exactTitle, formatUsd } from '../ui/format'
import { priceDecimals } from '../ui/charts/ticks'

export const FILLS_TITLE = 'Fills'

export interface FillMeasures { slippageBps: number | null; fillScore: number | null; fillGrade: string | null }
export interface HiddenMeasures { slippage: boolean; score: boolean; grade: boolean }

export function fillsCountLine(total: number, venue: string): string {
  return `${total} ${total === 1 ? 'fill' : 'fills'} on ${venue}`
}

/**
 * The page header's sentence. Before the first page of fills has arrived there is no count and no venue to state: "0 fills on All
 * exchanges" would be a finding about data that has not loaded (orders of 2026-12-03, step 1). A loaded account with no fills still says 0.
 */
export function fillsDescription(loaded: boolean, total: number, venue: string): string {
  const base = 'Each execution with its price, size and fee.'
  return loaded ? `${base} ${fillsCountLine(total, venue)}.` : base
}

/**
 * Before the rows are in, what the loaded data hides is not known, so the measure columns are not drawn: the table starts with the columns every
 * Fills table has, and a column appears only once a row carries a value for it.
 */
export const PENDING_HIDDEN: HiddenMeasures = { slippage: true, score: true, grade: true }

/** "Showing 51 to 100 of 721" (1-based, last page clamped to the total); null for an empty list, which has no range to state. */
export function pageRangeLine(page: number, total: number, pageSize: number): string | null {
  if (total <= 0) return null
  return `Showing ${Math.min((page - 1) * pageSize + 1, total)} to ${Math.min(page * pageSize, total)} of ${total}`
}

/** Nothing loaded says nothing (no column is hidden): "not computed" is a finding about rows, and there are none. */
export function hiddenMeasures(rows: readonly FillMeasures[]): HiddenMeasures {
  if (rows.length === 0) return { slippage: false, score: false, grade: false }
  return {
    slippage: rows.every((r) => r.slippageBps == null),
    score: rows.every((r) => r.fillScore == null),
    grade: rows.every((r) => !r.fillGrade),
  }
}

/**
 * Why a measure is not computed, from the code that decides it. `v1Computed` is the trades route's flag
 * (`backend/src/routes/audit.ts:139-142`, `v1Flag` at `:146`): false for a demo account none of whose trades carries a v1
 * score, because the v1 enrichment "needed invented arrival prices" (comment at `:139-141`) and none were invented.
 * Otherwise no loaded fill simply carries a value.
 */
export function notComputedLine(hidden: HiddenMeasures, v1Computed: boolean | undefined): string | null {
  // design v5, D8 class (a) (PROPOSAL §4 row 1): an account whose trades never carried the v1 per-fill measures does not get a
  // "not computed" sentence: the columns are simply not drawn. The per-fill v1 score is frozen with v1 and was never stored for it.
  if (v1Computed === false) return null
  const names: string[] = []
  if (hidden.slippage) names.push('slippage')
  if (hidden.score) names.push('score')
  if (hidden.grade) names.push('grade')
  if (hidden.score) names.push('the average score')   // the tile that averages the score goes with it
  if (names.length === 0) return null
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const why = `No loaded fill carries a value for ${names.length === 1 ? 'it' : 'them'}.`
  return `Not computed for this data: ${list}. ${why}`
}

/**
 * The ledger's column labels in order, with the all-not-computed measure columns left out. Design v5 (2026-11-26): no row number, no
 * venue (one sentence under the title names it), the size is a column. A demo's fee is the published rate, and its header says so.
 */
export function fillsColumns(hidden: HiddenMeasures, publishedRate = true): string[] {
  return [
    'Time (UTC)', 'Symbol', 'Side', 'Price', 'Size', 'Notional', publishedRate ? 'Fee (published rate)' : 'Fee', AGAINST_PUBLIC_LABEL,
    ...(hidden.slippage ? [] : ['Slippage']), 'Maker or taker', ...(hidden.score ? [] : ['Score']), ...(hidden.grade ? [] : ['Grade']),
  ]
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Share of fills as a percent: an integer, one decimal under 10%. A missing share is not computed, never 0%. */
export function shareLabel(r: number | null | undefined): string {
  if (!isNum(r)) return 'not computed'
  const p = r * 100
  if (p < 10) { const one = p.toFixed(1); if (Number(one) < 10) return `${one}%` }
  return `${Math.round(p)}%`
}

export const AGAINST_PUBLIC_LABEL = 'Against public trades'
/** The header's tooltip: the rule, as the server's measurement applies it (ml-service/measure/fill_vs_public.py, method fill-vs-public/1). */
export const AGAINST_PUBLIC_RULE =
  'The fill price against the middle of the public trades just before it: the mean of the last buyer-initiated and the last seller-initiated trade, each no older than 5 seconds. A buyer-initiated trade is one where the buyer took the seller\'s price; a seller-initiated trade is the reverse. A trade at the same millisecond as the fill is not used. A fill with no such trade on one side in that time has no value.'

/** What the server serves per fill (`fillVsPublic`): bps signed, positive = the fill price was above the mid on a buy, or below it on a sell. */
export interface FillVsPublicServed { bps: number | null; side: 'buy' | 'sell'; reason: string | null; methodVersion: string | null }
export interface AgainstPublic { kind: 'value' | 'insufficient'; text: string; title: string | null }

/**
 * The cell's words from the served value: a buy "paid 4.0 bps above the mid", a sell "received 1.2 bps above the mid", past tense, no colour and
 * no judgement. The direction is where the fill price sat against the mid (a buy with a positive value paid above it; a sell with a positive
 * value received below it). The exact served value is in the title. A value that rounds to 0.0 reads "at the mid". No value: "insufficient
 * data" with the served reason, never 0.
 */
export function againstPublicCell(v: FillVsPublicServed | null | undefined): AgainstPublic {
  if (!v || typeof v !== 'object') return { kind: 'insufficient', text: 'insufficient data: no value was served', title: null }
  if (v.bps === null || v.bps === undefined) return { kind: 'insufficient', text: `insufficient data: ${v.reason || 'no reason was served'}`, title: null }
  if (!isNum(v.bps)) return { kind: 'insufficient', text: 'insufficient data: the served value is not a number', title: null }
  const buy = v.side !== 'sell'
  const verb = buy ? 'paid' : 'received'
  const abs = Math.abs(v.bps)
  const above = buy === (v.bps > 0)
  const title = v.bps === 0 ? 'Exactly at the mid' : `Exactly ${abs.toFixed(4)} bps ${above ? 'above' : 'below'} the mid`
  const shown = abs.toFixed(1)
  return { kind: 'value', text: shown === '0.0' ? `${verb} at the mid` : `${verb} ${shown} bps ${above ? 'above' : 'below'} the mid`, title }
}

/** `lowerBound` is served for a demo account: its stored prints are a cut, so "covered" is a count of at least that many. */
export interface FillsCoverage { fills: number; covered: number; lowerBound?: boolean }
const STORED = (c: FillsCoverage) => (c.lowerBound === true ? ' in the stored trades' : '')
const COVERED = (c: FillsCoverage) => `${c.lowerBound === true ? 'at least ' : ''}${n0(c.covered)} of ${n0(c.fills)}`
const validCoverage = (c: FillsCoverage | null | undefined): c is FillsCoverage =>
  !!c && Number.isInteger(c.fills) && Number.isInteger(c.covered) && c.fills >= 0 && c.covered >= 0 && c.covered <= c.fills
const n0 = (n: number) => n.toLocaleString('en-US')

/** "503 of 607 fills had a buyer-initiated and a seller-initiated public trade within 5 s", from the served counts; null when nothing valid was served or there are no fills. */
export function coverageSentence(c: FillsCoverage | null | undefined): string | null {
  if (!validCoverage(c) || c.fills === 0) return null
  return `${COVERED(c)} ${c.fills === 1 ? 'fill had' : 'fills had'} a buyer-initiated and a seller-initiated public trade within 5 s${STORED(c)}`
}

/** The coverage card: the served counts as they are (no share is computed here). */
export function fillsCoverageTile(c: FillsCoverage | null | undefined): FillTile {
  const label = 'Public-trade coverage'
  if (c === null || c === undefined) return { id: 'coverage', label, value: 'insufficient data', sub: 'the server sent no coverage' }
  if (!validCoverage(c)) return { id: 'coverage', label, value: 'insufficient data', sub: 'the served count is inconsistent' }
  if (c.fills === 0) return { id: 'coverage', label, value: 'insufficient data', sub: 'no fills in this period' }
  return { id: 'coverage', label, value: COVERED(c), sub: `${c.fills === 1 ? 'fill had' : 'fills had'} a buyer-initiated and a seller-initiated public trade within 5 s${STORED(c)}` }
}

export interface FillTile { id: 'fills' | 'maker' | 'notional' | 'fees' | 'coverage'; label: string; value: string; sub: string }
interface ScoreBody { current?: { fills: number; orders: number; notionalUsd: number | null; makerRatio: number | null }; totalTrades?: number; totalNotional?: number; breakdown?: { makerRatio?: number } }

/**
 * The four cards of the Fills page. Every figure is served: `/audit/score` `current` (a rebuilt demo's present fills; the other accounts'
 * totals) and `/audit/orders-summary` for the fees. A figure the server did not send reads in words, never 0. A demo's fees are the
 * published rate, which no market data checks, and the card says so.
 */
export function fillsTiles(audit: ScoreBody | null, ordersBody: unknown, demo: boolean): FillTile[] {
  const cur = audit?.current
  const fills = cur ? cur.fills : audit?.totalTrades
  const orders = cur?.orders
  const notional = cur ? cur.notionalUsd : audit?.totalNotional
  const maker = cur ? cur.makerRatio : audit?.breakdown?.makerRatio
  const body = ordersBody as { available?: boolean; shortfall?: { totals?: { fees?: { usd?: number } | null } } } | null
  const fees = body?.available === true ? body.shortfall?.totals?.fees?.usd : undefined
  const publishedRate = demo && isNum(fees)
  return [
    { id: 'fills', label: 'Fills', value: isNum(fills) ? fills.toLocaleString('en-US') : 'not computed',
      sub: isNum(orders) ? `in ${orders.toLocaleString('en-US')} ${orders === 1 ? 'order' : 'orders'}` : 'stored for this account' },
    { id: 'maker', label: 'Maker share', value: shareLabel(maker), sub: 'of fills added liquidity' },
    { id: 'notional', label: 'Notional', value: isNum(notional) ? formatUsd(notional) : 'not computed', sub: 'of all fills' },
    isNum(fees)
      ? { id: 'fees', label: publishedRate ? 'Fees (published rate)' : 'Fees', value: formatUsd(fees), sub: publishedRate ? 'not independently measured' : 'paid on these fills' }
      : { id: 'fees', label: 'Fees', value: 'insufficient data', sub: 'no fee was stored for these orders' },
  ]
}

/** The four tiles before the figures arrive: their labels only. The page draws a skeleton in place of each value (no "not computed"). */
export function fillsPendingTiles(demo: boolean): Array<Pick<FillTile, 'id' | 'label'>> {
  return [
    { id: 'fills', label: 'Fills' }, { id: 'maker', label: 'Maker share' }, { id: 'notional', label: 'Notional' },
    { id: 'fees', label: demo ? 'Fees (published rate)' : 'Fees' }, { id: 'coverage', label: 'Public-trade coverage' },
  ]
}

export const sideWord =(side: string): string => (side === 'BUY' ? 'Buy' : side === 'SELL' ? 'Sell' : side)
export const roleWord = (isMaker: boolean): string => (isMaker ? 'Maker' : 'Taker')

/** A fee in money style: 2 decimals, "<$0.01" with the exact value in the title when it is a real fee below a cent. No fee: not computed. */
export function feeCell(feeUsd: number | null | undefined): { text: string; title: string | null } {
  if (!isNum(feeUsd)) return { text: 'not computed', title: null }
  return { text: formatUsd(feeUsd), title: exactTitle(feeUsd, 'usd') }
}

/**
 * The price decimals of each symbol: the decimals its loaded prices use (trade prices are multiples of the symbol's tick size, which is
 * not stored; the receipt chart infers it the same way), never fewer than 2, so a page of round prices does not lose its cents.
 */
export function priceDecimalsBySymbol(rows: ReadonlyArray<{ symbol: string; executionPrice: number }>): Record<string, number> {
  const by: Record<string, number[]> = {}
  for (const r of rows) (by[r.symbol] ??= []).push(r.executionPrice)
  return Object.fromEntries(Object.entries(by).map(([s, p]) => [s, Math.max(2, priceDecimals(p))]))
}

export function priceCell(p: number | null | undefined, decimals: number): string | null {
  if (!isNum(p)) return null
  return p.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

/** A size with up to 8 decimals and no trailing zeros. */
export function sizeCell(q: number | null | undefined): string | null {
  return isNum(q) ? q.toLocaleString('en-US', { maximumFractionDigits: 8 }) : null
}
