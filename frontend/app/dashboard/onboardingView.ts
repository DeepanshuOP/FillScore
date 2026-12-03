import { count, textTime } from '../lib/format'

/**
 * The onboarding checklist on Home (design v5 server features 2, PROPOSAL §4 rows 7 and 12): the words for what
 * `GET /api/account/onboarding` served. Wording only: every state, count and time comes from the server and is printed as served. Only the
 * next step carries the one primary action; an optional step keeps one quiet link until it is done. An answer that is not the expected
 * shape is "insufficient data", never a ticked step.
 */
type Key = 'connectKey' | 'firstSync' | 'firstMeasuredOrder' | 'firstSignedReport' | 'exportCheck'
interface Step { key: Key; done: boolean; optional: boolean; exchanges?: string[]; state?: string; finishedAt?: string | null; measuredOrders?: number }
export interface OnboardingBody { steps: Step[]; next: Key | null }
export interface ChecklistItem {
  key: Key
  label: string
  optional: boolean
  status: 'done' | 'next' | 'todo' | 'optional'
  detail: string
  action: { label: string; href: string } | null
  /** True for the one primary action of the card (the next required step, when it has an action). */
  primary: boolean
}
export interface Checklist { items: ChecklistItem[]; unreadable: string | null }

const ORDER: Key[] = ['connectKey', 'firstSync', 'firstMeasuredOrder', 'firstSignedReport', 'exportCheck']
const LABELS: Record<Key, string> = {
  connectKey: 'Connect a read-only key', firstSync: 'First sync finished', firstMeasuredOrder: 'First measured order',
  firstSignedReport: 'First signed report', exportCheck: 'Check an exchange export',
}
const VENUE: Record<string, string> = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX' }
const CONNECT = '/app/connect'

const isStep = (v: unknown): v is Step => {
  const s = v as Record<string, unknown> | null
  return !!s && typeof s === 'object' && ORDER.includes(s.key as Key) && typeof s.done === 'boolean' && typeof s.optional === 'boolean'
}

function syncDetail(s: Step): { detail: string; action: ChecklistItem['action'] } {
  const sync = { label: s.done || s.state === 'running' ? 'Sync again' : 'Sync your orders', href: CONNECT }
  if (s.done) {
    const when = s.finishedAt ? ` ${textTime(s.finishedAt)}` : ''
    return { detail: s.state === 'partial' ? `Finished in part${when}.` : `Finished${when}.`, action: null }
  }
  switch (s.state) {
    case 'running': return { detail: 'A sync is running.', action: null }
    case 'failed': return { detail: 'The last sync did not finish.', action: { label: 'Sync your orders', href: CONNECT } }
    case 'needs_attention': return { detail: 'The last sync needs attention.', action: { label: 'Sync your orders', href: CONNECT } }
    default: return { detail: 'No sync has run yet.', action: { label: sync.label, href: CONNECT } }
  }
}

export function describeChecklist(status: number | null, body: unknown): Checklist {
  if (status === null) return { items: [], unreadable: null }
  const b = body as { steps?: unknown; next?: unknown } | null
  const steps = b && Array.isArray(b.steps) ? b.steps : null
  if (status !== 200 || !steps || steps.length !== ORDER.length || !steps.every(isStep) || !ORDER.every((k, i) => (steps[i] as Step).key === k)) {
    return { items: [], unreadable: 'Insufficient data: the checklist could not be read.' }
  }
  const next = (b as { next: unknown }).next
  const items = (steps as Step[]).map((s): ChecklistItem => {
    let detail = ''
    let action: ChecklistItem['action'] = null
    if (s.key === 'connectKey') {
      if (s.done) detail = `Connected: ${(s.exchanges ?? []).map((e) => VENUE[e] ?? e).join(', ')}.`
      else { detail = 'FillScore asks for a read-only key. A key that can trade or withdraw is refused before it is stored.'; action = { label: 'Connect an exchange', href: CONNECT } }
    } else if (s.key === 'firstSync') {
      ({ detail, action } = syncDetail(s))
    } else if (s.key === 'firstMeasuredOrder') {
      if (s.done) detail = `${count(s.measuredOrders ?? 0, 'order')} measured.`
      else { detail = 'No order has been measured yet. Orders are measured against public trades after a sync.'; action = { label: 'Sync again', href: CONNECT } }
    } else if (s.key === 'firstSignedReport') {
      if (s.done) detail = 'A signed report has been made.'
      else { detail = 'No signed report has been counted yet (counting began when the counter was added). A signed report can be checked without FillScore.'; action = { label: 'Open Reports', href: '/app/reports' } }
    } else {
      if (s.done) detail = 'An export has been checked.'
      else { detail = 'For trades in an exchange app you cannot connect. Optional.'; action = { label: 'Check an exchange export', href: '/app/check' } }
    }
    const isNext = next === s.key
    // only the next required step and the optional step's quiet link keep an action; a done step has none
    if (s.done) action = null
    else if (!isNext && !s.optional) action = null
    const statusOf: ChecklistItem['status'] = s.done ? 'done' : s.optional ? 'optional' : isNext ? 'next' : 'todo'
    return { key: s.key, label: LABELS[s.key], optional: s.optional, status: statusOf, detail, action, primary: isNext && !s.optional && action !== null }
  })
  return { items, unreadable: null }
}
