import { money } from '../lib/format'
import { daysWord, previousSentence, type PreviousBlock } from '../lib/period'

/** The legend of the lighter columns: "The 15 days before, day by day"; "The day before" for one day; "The days before" when the length was not served. */
export function legendBefore(days: number | null): string {
  const w = daysWord(days)
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} before, day by day`
}

/**
 * View model of "Cost per day" (orders of 2026-12-03, step 3). Every figure is served: GET /audit/cost-by-day sums the orders of each
 * UTC day on the server, and a previous period of equal length comes with the same days by index. This file labels days and formats
 * money, nothing more: no sum, no difference. A day with no order has no column; a figure that was not measured reads in words.
 */
interface ServedDay { day: string; index: number | null; orders: number; totalUsd: number | null; feesUsd: number | null; unfilledUsd: number | null; executionUsd: number | null }
interface DayBody {
  available?: boolean; reason?: string; window?: unknown | null; days?: ServedDay[]
  previous?: PreviousBlock & { days?: ServedDay[] }
  axis?: { min?: unknown; max?: unknown; ticks?: Array<{ usd?: unknown; text?: unknown }> }
}

/** The y axis the server computed for the chart (services/dayAxis.ts): ticks with their dollar text, printed as served. */
export interface ServedAxis { min: number; max: number; ticks: Array<{ usd: number; text: string }> }
function axisOf(a: DayBody['axis']): ServedAxis | null {
  if (!a || !fin(a.min) || !fin(a.max) || !Array.isArray(a.ticks) || a.ticks.length === 0) return null
  const ticks = a.ticks.map((t) => (fin(t?.usd) && typeof t.text === 'string' ? { usd: t.usd, text: t.text } : null))
  if (ticks.some((t) => t === null)) return null
  return { min: a.min, max: a.max, ticks: ticks as ServedAxis['ticks'] }
}

export interface DayRowView {
  day: string; label: string; orders: number
  total: number | null; fees: number | null; unfilled: number | null; execution: number | null
  totalText: string; feesText: string; unfilledText: string; executionText: string
  /** The previous period's day at the same index, its served total and the words for it. */
  prevDay: string | null; prev: number | null; prevText: string | null
}
export type CostByDayView =
  | { kind: 'state'; text: string }
  | { kind: 'rows'; rows: DayRowView[]; /** The served y axis, null when the server sent none. */ axis: ServedAxis | null; compare: boolean; previousNote: string | null; /** The previous period's length in days, as served. */ previousDays: number | null }

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const dayLabel = (day: string, withYear: boolean) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
/** The words for a figure of a day: the money, "no orders" for an empty day, "not measured" for orders without that figure. */
const cell = (v: number | null, orders: number): string => (fin(v) ? (money(v) ?? 'not measured') : orders === 0 ? 'no orders' : 'not measured')

export function costByDayView(body: unknown): CostByDayView {
  const b = body as DayBody | null
  if (!b) return { kind: 'state', text: 'insufficient data: the server sent no daily costs' }
  if (b.available === false) return { kind: 'state', text: b.reason === 'no_orders_in_window' ? 'insufficient data: no orders were placed in this period' : 'insufficient data: no orders' }
  const days = b.days ?? []
  if (days.length === 0) return { kind: 'state', text: 'insufficient data: no orders' }
  const withYear = days[0].day.slice(0, 4) !== days[days.length - 1].day.slice(0, 4)
  const prev = b.previous?.available ? (b.previous.days ?? []) : null
  const prevByIndex = new Map((prev ?? []).filter((d) => d.index !== null).map((d) => [d.index as number, d]))
  const rows = days.map((d): DayRowView => {
    const p = d.index !== null ? prevByIndex.get(d.index) : undefined
    return {
      day: d.day, label: dayLabel(d.day, withYear), orders: d.orders,
      total: fin(d.totalUsd) ? d.totalUsd : null, fees: fin(d.feesUsd) ? d.feesUsd : null,
      unfilled: fin(d.unfilledUsd) ? d.unfilledUsd : null, execution: fin(d.executionUsd) ? d.executionUsd : null,
      totalText: cell(d.totalUsd, d.orders), feesText: cell(d.feesUsd, d.orders), unfilledText: cell(d.unfilledUsd, d.orders), executionText: cell(d.executionUsd, d.orders),
      prevDay: p ? p.day : null, prev: p && fin(p.totalUsd) ? p.totalUsd : null, prevText: p ? cell(p.totalUsd, p.orders) : null,
    }
  })
  return { kind: 'rows', rows, axis: axisOf(b.axis), compare: !!prev, previousNote: b.previous ? previousSentence(b.previous) : null, previousDays: fin(b.previous?.window?.days) ? b.previous!.window.days : null }
}
