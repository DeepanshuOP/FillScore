import type { GradeView, Headline } from './headline'
import { bps, count, money } from '../lib/format'
import { againstLine, type PreviousBlock } from '../lib/period'

/**
 * The four KPI tiles of Home and Costs (design v5, PROPOSAL §5): Total cost, Fees, Unfilled orders (modelled), Execution grade.
 * Formatting and selection of served values only: nothing is computed. A figure that is missing reads "not computed" (the state the
 * production page already used for a missing headline); a fee that was not independently measured says so under the figure, and the
 * total says how much of it was modelled for unfilled orders (review of 2026-11-24: part of a demo's total was never paid).
 *
 * Period (orders of 2026-12-03): with a comparison the answer carries `previous`, the server's figures for the window before; a money
 * tile prints them as "against $Y in the N days before" (`against`). The grade is never recomputed per window, so with a window the
 * grade tile says "whole history". No arrow, no colour, no word that judges.
 */
export interface TileSpec { id: 'total' | 'fees' | 'unfilled' | 'grade'; label: string; value: string; sub?: string; against?: string }

interface Term { usd: number; bps: number }
interface OrdersShape {
  available?: boolean; reason?: string; window?: unknown | null
  shortfall?: { totals?: Record<string, Term | null> | null } | null
  previous?: PreviousBlock & { figures?: { shortfall?: { totals?: Record<string, Term | null> | null } | null; unfilledCost?: { usd?: number | null } | null } }
}
const shape = (ordersBody: unknown) => ordersBody as OrdersShape | null
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const termOf = (ordersBody: unknown, key: 'fees'): Term | null => {
  const t = shape(ordersBody)?.shortfall?.totals?.[key]
  return t && Number.isFinite(t.usd) ? t : null
}

/** The previous window's dollar figure for a tile, formatted as the page formats money; null when the server sent none. */
function previousMoney(ordersBody: unknown, id: 'total' | 'fees' | 'unfilled'): string | null {
  const f = shape(ordersBody)?.previous?.figures
  const usd = id === 'unfilled' ? f?.unfilledCost?.usd : f?.shortfall?.totals?.[id]?.usd
  return finite(usd) ? money(usd) : null
}

export function kpiTiles(headline: Headline | null, ordersBody: unknown, grade: GradeView | null, band: [number, number] | null): TileSpec[] {
  const o = shape(ordersBody)
  const windowed = !!o?.window
  if (o?.available === false && o.reason === 'no_orders_in_window') {
    const none = (id: 'total' | 'fees' | 'unfilled', label: string): TileSpec => ({ id, label, value: 'insufficient data', sub: 'no orders were placed in this period' })
    return [none('total', 'Total cost'), none('fees', 'Fees'), none('unfilled', 'Unfilled orders (modelled)'), gradeTile(grade, band, windowed)]
  }
  const fees = termOf(ordersBody, 'fees')
  const total: TileSpec = headline
    ? { id: 'total', label: 'Total cost', value: money(headline.totalUsd) ?? 'not computed',
        sub: [bps(headline.totalBps), count(headline.orders, 'order'), headline.unfilledUsd ? `includes ${money(headline.unfilledUsd)} modelled for unfilled orders` : null].filter(Boolean).join(', ') }
    : { id: 'total', label: 'Total cost', value: 'not computed' }
  const feeTile: TileSpec = fees
    ? { id: 'fees', label: 'Fees', value: money(fees.usd) ?? 'not computed', sub: headline?.feesNotMeasured ? 'published rate, not independently measured' : (bps(fees.bps) ?? undefined) }
    : { id: 'fees', label: 'Fees', value: 'insufficient data', sub: 'no fee was stored for these orders' }
  const unfilled: TileSpec = headline && headline.unfilledUsd !== null
    ? { id: 'unfilled', label: 'Unfilled orders (modelled)', value: money(headline.unfilledUsd) ?? 'not computed',
        sub: headline.unfilledOrders !== null ? `${count(headline.unfilledOrders, 'order')} that never filled` : undefined }
    : { id: 'unfilled', label: 'Unfilled orders (modelled)', value: 'insufficient data', sub: 'no unfilled order was measured' }
  const tiles = [total, feeTile, unfilled]
  if (o?.previous) {
    for (const t of tiles) { const a = againstLine(previousMoney(ordersBody, t.id as 'total' | 'fees' | 'unfilled'), o.previous); if (a) t.against = a }
  }
  return [...tiles, gradeTile(grade, band, windowed)]
}

function gradeTile(grade: GradeView | null, band: [number, number] | null, windowed: boolean): TileSpec {
  const label = windowed ? 'Execution grade (whole history)' : 'Execution grade'
  return grade && grade.kind === 'graded'
    ? { id: 'grade', label, value: `${grade.letter}, ${grade.score.toFixed(1)}`,
        sub: `of 100, measured (score ${grade.scoringVersion.replace(/^v/, '')})${band ? `, range ${band[0].toFixed(1)} to ${band[1].toFixed(1)}` : ''}` }
    : { id: 'grade', label, value: 'not computed', sub: grade?.kind === 'none' ? grade.text : undefined }
}
