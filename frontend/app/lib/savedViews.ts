import { monthLabel } from '../utils/periodLabel'
import type { PeriodState } from './period'

/**
 * Saved views of Orders and Fills (server features 2, step 6): the browser's half. A view is a name for the page's filters and its period,
 * held as address parameters. The same list of parameters is kept by the server (backend services/savedViews.ts). A real account keeps its
 * views on the server (`/api/views`); a demo account keeps them here, in the browser (no demo account has a token to own a row). Nothing here
 * computes a figure.
 */
export type ViewPage = 'orders' | 'fills'
export interface SavedViewItem { id: string; page: ViewPage; name: string; params: Record<string, string>; createdAt: string }

export const VIEW_NAME_MAX = 40
export const VIEW_MAX_PER_PAGE = 20
export const VIEW_PARAMS: Record<ViewPage, readonly string[]> = {
  orders: ['q', 'side', 'from', 'to', 'compare'],
  fills: ['symbol', 'side', 'grade', 'from', 'to', 'compare'],
}
const PERIOD_KEYS = ['from', 'to', 'compare']

const isUnset = (v: string | null | undefined) => !v || !v.trim() || v === 'ALL' || v === 'all'

/** The parameters of the current page state: the filters that are set (a filter at "all" is not one) and the period (none for the whole history). */
export function viewParamsOf(page: ViewPage, filters: Record<string, string | null | undefined>, period: PeriodState): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of VIEW_PARAMS[page]) {
    if (PERIOD_KEYS.includes(k)) continue
    const v = filters[k]
    if (!isUnset(v)) out[k] = (v as string).trim()
  }
  if (period.from && period.to) {
    out.from = period.from; out.to = period.to
    if (period.compare) out.compare = 'previous'
  }
  return out
}

const SIDE_WORDS: Record<string, string> = { BUY: 'Buy', SELL: 'Sell' }

/** The view in words, for its list row. */
export function describeSavedView(page: ViewPage, params: Record<string, string>): string {
  const parts: string[] = []
  if (page === 'orders' && params.q) parts.push(`Text "${params.q}"`)
  if (page === 'fills' && params.symbol) parts.push(params.symbol)
  if (params.side) parts.push(SIDE_WORDS[params.side] ?? params.side)
  if (page === 'fills' && params.grade) parts.push(`Grade ${params.grade}`)
  const filters = parts.length ? parts.join(' · ') : 'No filters'
  const period = params.from && params.to ? `${monthLabel(params.from, params.to)}${params.compare === 'previous' ? ', with the previous period' : ''}` : 'Whole history'
  return `${filters} · ${period}`
}

/**
 * The address that applies a view: `userId` and `sample` stay (the account on screen does not change), every other view parameter of the
 * address is dropped, then the saved ones are set. Anything else in the address (an open order) is dropped with them.
 */
export function hrefForView(pathname: string, page: ViewPage, params: Record<string, string>, current: URLSearchParams): string {
  const next = new URLSearchParams()
  for (const k of ['userId', 'sample']) { const v = current.get(k); if (v !== null) next.set(k, v) }
  for (const k of VIEW_PARAMS[page]) if (params[k] !== undefined) next.set(k, params[k])
  const q = next.toString()
  return q ? `${pathname}?${q}` : pathname
}

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void }
const keyOf = (demoId: string, page: ViewPage) => `fs-views:${demoId}:${page}`
const isItem = (x: unknown, page: ViewPage): x is SavedViewItem => {
  const v = x as Partial<SavedViewItem> | null
  return !!v && typeof v.id === 'string' && v.page === page && typeof v.name === 'string' && v.name.length > 0 && v.name.length <= VIEW_NAME_MAX
    && !!v.params && typeof v.params === 'object' && typeof v.createdAt === 'string'
}

/** A demo account's views for a page, from the browser; anything that is not a list of views reads as none. */
export function readLocalViews(demoId: string, page: ViewPage, store: Store = localStorage): SavedViewItem[] {
  try {
    const raw = store.getItem(keyOf(demoId, page))
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((x) => isItem(x, page)) : []
  } catch { return [] }
}

export function writeLocalViews(demoId: string, page: ViewPage, views: SavedViewItem[], store: Store = localStorage): void {
  try { store.setItem(keyOf(demoId, page), JSON.stringify(views)) } catch { /* a full or blocked store keeps nothing */ }
}
