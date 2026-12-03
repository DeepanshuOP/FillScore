/**
 * The period picker's pure rules (orders of 2026-12-03, step 2). A period is [from, to): `from` inclusive, `to` exclusive, both as
 * UTC dates (YYYY-MM-DD); no period is the whole history. The browser builds the address and formats served values. It computes no
 * money figure and no difference of money: the previous period's figures and its length in days are served (backend
 * services/window.ts), and the words here only place them in a sentence.
 */
import { count } from './format'
import { monthLabel } from '../utils/periodLabel'

export interface PeriodState { from: string | null; to: string | null; compare: boolean }
export const WHOLE_HISTORY: PeriodState = { from: null, to: null, compare: false }

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
/** A date that exists in the calendar (2024-02-30 does not). */
function validDate(s: string | null): s is string {
  const m = s ? DATE.exec(s) : null
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

/** The period an address asks for. Anything the server would refuse (one end, an impossible date, an empty or reversed window) reads as the whole history. */
export function periodFromParams(get: (key: string) => string | null): PeriodState {
  const from = get('from'), to = get('to')
  if (!validDate(from) || !validDate(to) || from >= to) return WHOLE_HISTORY   // YYYY-MM-DD strings order like dates
  return { from, to, compare: get('compare') === 'previous' }
}

/** The extra query parameters for an audit request ('' for the whole history; starts with '&' so it follows an existing query). */
export function periodQuery(p: PeriodState): string {
  if (!p.from || !p.to) return ''
  return `&from=${p.from}&to=${p.to}${p.compare ? '&compare=previous' : ''}`
}

/** `periodQuery` appended to a query that may be empty ('' or '?userId=...'). */
export function joinQuery(query: string, extra: string): string {
  if (!extra) return query
  return query.includes('?') ? `${query}${extra}` : `?${extra.slice(1)}`
}

/** The period in words: "Whole history", "January 2024" for one calendar month, else "Jan 5 – Jan 19, 2024" (the last day, as the end is exclusive). */
export function periodWords(p: PeriodState): string {
  if (!p.from || !p.to) return 'Whole history'
  return monthLabel(p.from, p.to)
}

/** The day after a date: the exclusive end for a range whose last day was picked. */
export function nextDay(ymd: string): string {
  const m = DATE.exec(ymd)!
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1)).toISOString().slice(0, 10)
}

/** The `previous` block of a windowed answer (backend previousStatus plus the window the server computed). */
export type PreviousBlock = { window: { from: string | null; to: string | null; days: number | null } } & (
  | { available: true; orders: number }
  | { available: false; reason: 'no_orders_before' | 'too_few_orders'; orders: number; minimum: number; firstOrderAt: string | null }
)

const dateWords = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
/** "the day" (one), "the 10 days", "the 0.5 days"; a length the server did not send reads "the days". */
export function daysWord(d: number | null): string {
  if (d === null) return 'the days'
  return d === 1 ? 'the day' : `the ${Number.isInteger(d) ? d : d.toFixed(1)} days`
}

/** The sentence for a previous period that cannot be shown; null when it can. */
export function previousSentence(prev: PreviousBlock): string | null {
  if (prev.available) return null
  if (prev.reason === 'no_orders_before') return `insufficient data: no orders before ${prev.window.to ? dateWords(prev.window.to) : 'this period'}`
  return `insufficient data: ${count(prev.orders, 'order')} in ${daysWord(prev.window.days)} before, ${prev.minimum} are needed`
}

/**
 * "against $Y in the N days before": `value` is the previous period's figure as the page formats it (null: that figure was not
 * measured there). No arrow and no colour: the line states two figures and judges neither.
 */
export function againstLine(value: string | null, prev: PreviousBlock | null | undefined): string | null {
  if (!prev) return null
  const insufficient = previousSentence(prev)
  if (insufficient) return insufficient
  if (value === null) return `insufficient data: this figure was not measured in ${daysWord(prev.window.days)} before`
  return `against ${value} in ${daysWord(prev.window.days)} before`
}
