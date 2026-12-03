/**
 * The receipt's explanatory sentences (design v3 fixes A5): sentence case, past tense. Only printed labels (ORDER,
 * MARKET, FILLS, COSTS, TOTAL, SOURCE) are uppercase. Figures come from the replay API, formatted by formatSignedBps.
 */
import { formatSignedBps, formatUsd } from '../ui/format'

export interface ExpectedCost { expectedBps: number | null; lowBps: number | null; highBps: number | null; level: number; reason?: string | null }

export function expectedLine(ec: ExpectedCost): string {
  if (ec.expectedBps === null) return `Cost estimate: insufficient data (${ec.reason ?? 'no reason was stored'}).`
  const range = ec.lowBps !== null && ec.highBps !== null
    ? ` (${Math.round(ec.level * 100)}% range ${formatSignedBps(ec.lowBps)} to ${formatSignedBps(ec.highBps)})` : ''
  return `Orders like it were modelled to cost ${formatSignedBps(ec.expectedBps)}${range}.`
}

/**
 * The receipt's unfilled-line note (fixes F2): the figure on the "Unfilled orders" line is a modelled cost, not money that
 * left the account. null when the line has no figure or it is zero (nothing to explain).
 */
export function unfilledLineNote(usd: number | null | undefined): string | null {
  if (typeof usd !== 'number' || !Number.isFinite(usd) || usd === 0) return null
  return `Unfilled orders, ${formatUsd(usd)}: the market moved away from the part that never filled. No money left the account for it.`
}

/** Deepanshu's decision 2026-11-23: a fee line says on the line that the rate is the published one (the unfilled line says modelled). */
export const FEE_LINE = 'Fees (published rate)'

/**
 * The cost lines a receipt prints. An order with no fills did not trade: its execution, spread, impact and fee lines are zero by
 * construction, and a table of them reads as a finding. It keeps only the unfilled (modelled) line; the total is printed apart.
 */
export function receiptCostLines<T extends { key?: string }>(lines: T[], hasFills: boolean): T[] {
  return hasFills ? lines : lines.filter((l) => l.key === 'unfilled')
}

/** The printed label of one cost line on the order receipt. */
export function costLineLabel(d: { key?: string; label: string }): string {
  if (d.key === 'fees' || (d.key === undefined && d.label === 'Fees')) return FEE_LINE
  if (d.key === 'unfilled') return 'Unfilled orders (modelled)'
  return d.label
}

/**
 * Short glosses (Deepanshu's decision (c), 2026-11-26), worded from what the measurement code computes (ml-service/measure/orders.py):
 * spread = side x (fill price - mid at the fill) x qty; impact and timing = side x (mid at the fill - arrival mid) x qty; each summed over the
 * fills and given in bps of the order's value at the arrival mid. They describe a measurement; they claim no cause.
 */
export const GLOSS = {
  arrival: 'Arrival price: the mid-price (halfway between the best buy and sell prices) when the order was placed.',
  spread: 'Spread paid: how far each fill was from the mid-price at the time of that fill. Paying above it on a buy, or selling below it, counts as a cost.',
  impactTiming: 'Impact and timing: how far the mid-price had moved from the arrival price by the time of each fill, in the direction that cost the order. It does not separate the order\'s own effect from the market\'s movement.',
  makerShare: 'Maker share: the share of fills that added liquidity to the order book, rather than taking it.',
} as const

/** The glosses as the receipt's Notes list them, in the order the terms appear on the receipt (arrival first: the two costs are measured from it). */
export const glossNotes = (): string[] => [GLOSS.arrival, GLOSS.spread, GLOSS.impactTiming, GLOSS.makerShare]

/** The heading of the receipt's fills section: the times below it are UTC. */
export const FILLS_HEADING = 'FILLS (UTC)'

export const NO_FILLS = 'No fills: the order did not trade.'
export const NO_COST_TERMS = 'Insufficient data: no cost terms were stored.'

/**
 * What the COSTS section says when there are no cost lines (PROPOSAL §4 row 9). The replay route's notes tell the two cases apart:
 * "no stored measurement" is pending (the next sync measures the order), and "Not measured: <reason>." carries the pipeline's own
 * plain sentence. Wording only; the total line keeps NOT COMPUTED.
 */
export function costTermsState(notes: readonly string[]): string {
  if (notes.some((n) => n.startsWith('Insufficient data: this order has no stored measurement'))) return 'Not measured yet: the next sync measures this order.'
  const reason = notes.find((n) => n.startsWith('Not measured: '))
  return reason ?? NO_COST_TERMS
}
// Design v5 words (PROPOSAL §1): "prints" and "tape" are trade slang; the reader sees "public trades".
export const CHART_NOTE = 'Fills only; the public trades are in the source file.'
// Demo orders (the public trades are drawn): what the marks are. Past tense, no advice, no cause.
export const PRINTS_LEGEND = 'The triangles are buyer-initiated public trades and the circles seller-initiated ones. The diamonds are this order\'s fills and the dashed line is when the order was placed. The full day of public trades is in the source file.'
export const BARS_NOTE = 'SHA-256 of the order record. The bars draw it; they are not a scannable code.'
