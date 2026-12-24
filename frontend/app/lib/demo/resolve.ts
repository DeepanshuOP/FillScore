/**
 * The API's own answers for the three demo accounts, found by address, so the demo works while the API is asleep.
 *
 * The answers are written by the API code itself (backend/src/demoAnswers) and are never edited. Almost all are returned as they were
 * stored. Three lists are cut from a stored whole list instead of being stored once per filter: the fills (symbol, side, grade, page,
 * period), the orders ledger (period, cost order, page) and the period views without a comparison. The backend test asks this same function
 * and the real API for the same addresses and fails on any difference, so a cut here can never drift from the API's own.
 *
 * Pure: no file, no network. An address that is not known here answers null, and the caller asks the API.
 */
export const DEMO_IDS = ['demo-disciplined', 'demo-moderate', 'demo-aggressive'] as const
export type DemoId = (typeof DEMO_IDS)[number]
export const isDemoId = (v: unknown): v is DemoId => typeof v === 'string' && (DEMO_IDS as readonly string[]).includes(v)

type Json = Record<string, unknown>
interface Fill extends Json { _id: string; executedAt: string; symbol: string; side: string; fillGrade?: string; fillVsPublic?: { bps: number | null } }
interface Row extends Json { key: string; placedAt: string | null }
export interface StoredFile { type: string; name: string; base64: string }

/** One account's answers over its whole history. `answers` is keyed by address, without the account and with the parameters in order. */
export interface WholeAnswers {
  answers: Record<string, unknown>
  /** GET /audit/trades with every fill on one page. */
  trades: Json & { trades: Fill[] }
  /** GET /audit/orders-ledger with every order, and the keys of the same rows in the server's cost order. */
  ledger: Json & { orders: Row[] }
  costOrder: string[]
  replays: Record<string, unknown>
  files: Record<string, StoredFile>
}
/** The answers that depend on a period, for every period of whole days that holds orders: `<from>/<to>`. */
export interface PeriodAnswers {
  summary: Record<string, Json>
  days: Record<string, Json>
  fills: Record<string, { window: unknown; windowFigures: unknown }>
}
export type DemoAnswer = { kind: 'json'; body: unknown } | { kind: 'file'; file: StoredFile }

/** The address an answer is stored under: the path, then the parameters by name, without the account. */
export function answerKey(path: string, params: URLSearchParams): string {
  const rest = [...params].filter(([k]) => k !== 'userId').sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return rest.length ? `${path}?${new URLSearchParams(rest)}` : path
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const DEFAULT_PAGE = 50, MAX_PAGE = 10_000, MAX_LEDGER_PAGE = 500

/** The period of an address: null = the whole history, a key = a period of whole days, undefined = a form that is not stored. */
function periodOf(p: URLSearchParams): string | null | undefined {
  const from = p.get('from'), to = p.get('to')
  if (from === null && to === null) return null
  return from && to && DAY.test(from) && DAY.test(to) ? `${from}/${to}` : undefined
}

const onlyKnown = (p: URLSearchParams, known: string[]) => {
  const keys = [...p.keys()]
  return new Set(keys).size === keys.length && keys.every((k) => k === 'userId' || known.includes(k))
}

function whole(p: URLSearchParams, name: string, fallback: number, max: number): number | null {
  const raw = p.get(name)
  if (raw === null) return fallback
  return /^[1-9]\d{0,5}$/.test(raw) && Number(raw) <= max ? Number(raw) : null
}

const inside = (at: string | null, period: string | null) => {
  if (period === null) return true
  const [from, to] = period.split('/')
  const t = at === null ? NaN : Date.parse(at)
  return t >= Date.parse(from) && t < Date.parse(to)
}

/** A period view. Stored with its comparison; without one the answer is the same but for `previous`. */
function periodView(stored: Record<string, Json>, period: string, compare: string | null): unknown {
  const body = stored[period]
  if (!body || (compare !== null && compare !== 'previous')) return null
  if (compare) return body
  return Object.fromEntries(Object.entries(body).filter(([k]) => k !== 'previous'))
}

function fills(doc: WholeAnswers, periods: () => PeriodAnswers, p: URLSearchParams): unknown {
  if (!onlyKnown(p, ['symbol', 'side', 'grade', 'page', 'limit', 'from', 'to'])) return null
  const period = periodOf(p), page = whole(p, 'page', 1, 100_000), limit = whole(p, 'limit', DEFAULT_PAGE, MAX_PAGE)
  if (period === undefined || page === null || limit === null) return null
  const inPeriod = period === null ? null : periods().fills[period]
  if (period !== null && !inPeriod) return null
  const wanted = (name: string) => { const v = p.get(name); return v === null || v === '' || v === 'ALL' ? null : v }
  const symbol = wanted('symbol'), side = wanted('side'), grade = wanted('grade')
  const list = doc.trades.trades.filter((t) => (!symbol || t.symbol === symbol) && (!side || t.side === side) && (!grade || t.fillGrade === grade) && inside(t.executedAt, period))
  const start = (page - 1) * limit, rows = list.slice(start, start + limit), last = rows[rows.length - 1]
  return {
    v1Computed: doc.trades.v1Computed, ...(inPeriod ?? { window: null }),
    fillVsPublicCoverage: { fills: list.length, covered: list.filter((t) => typeof t.fillVsPublic?.bps === 'number').length, lowerBound: true },
    trades: rows, total: list.length, page, pages: Math.ceil(list.length / limit),
    nextCursor: last && start + limit < list.length ? cursorOf(last) : null,
  }
}

/** The API's cursor of a fill (backend services/tradeCursor.ts): base64url of "<ms>|<id>". */
const cursorOf = (t: Fill) => btoa(`${Date.parse(t.executedAt)}|${t._id}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

function ledger(doc: WholeAnswers, periods: () => PeriodAnswers, p: URLSearchParams): unknown {
  if (!onlyKnown(p, ['sort', 'limit', 'cursor', 'from', 'to'])) return null
  const period = periodOf(p), limit = whole(p, 'limit', 0, MAX_LEDGER_PAGE), sort = p.get('sort'), cursor = p.get('cursor')
  if (period === undefined || limit === null || (sort !== null && sort !== 'cost') || (cursor !== null && !limit)) return null
  const summary = period === null ? null : periods().summary[period]
  if (period !== null && !summary) return null
  if (summary && summary.available === false) return { available: false, reason: 'no_orders_in_window', window: summary.window }
  const byKey = new Map(doc.ledger.orders.map((r) => [r.key, r]))
  const ordered = sort ? doc.costOrder.map((k) => byKey.get(k)!) : doc.ledger.orders
  const list = ordered.filter((r) => inside(r.placedAt, period))
  const start = cursor === null ? 0 : list.findIndex((r) => r.key === cursor) + 1
  if (cursor !== null && start === 0) return null
  const rows = limit ? list.slice(start, start + limit) : list
  return {
    ...doc.ledger, orders: rows,
    ...(summary ? { counts: summary.counts, window: summary.window } : {}),
    ...(sort ? { sort } : {}),
    ...(limit ? { nextCursor: start + limit < list.length ? rows[rows.length - 1].key : null } : {}),
  }
}

/** The stored answer to one GET address of the demo account `doc` belongs to, or null when it is not one the site stores. */
export function resolveDemo(doc: WholeAnswers, periods: () => PeriodAnswers, path: string, params: URLSearchParams): DemoAnswer | null {
  const json = (body: unknown): DemoAnswer | null => (body === null || body === undefined ? null : { kind: 'json', body })
  const key = answerKey(path, params)
  if (Object.hasOwn(doc.answers, key)) return json(doc.answers[key])
  if (Object.hasOwn(doc.files, key)) return { kind: 'file', file: doc.files[key] }
  if (path === '/audit/trades') return json(fills(doc, periods, params))
  if (path === '/audit/orders-ledger') return json(ledger(doc, periods, params))
  if (path === '/audit/orders-summary' || path === '/audit/cost-by-day') {
    const period = periodOf(params)
    if (!period || !onlyKnown(params, ['from', 'to', 'compare'])) return null
    const all = periods()
    return json(periodView(path === '/audit/orders-summary' ? all.summary : all.days, period, params.get('compare')))
  }
  const receipt = /^\/audit\/orders\/([^/]+)\/replay$/.exec(path)
  if (receipt && onlyKnown(params, ['symbol'])) {
    const id = decodeURIComponent(receipt[1])
    const body = Object.hasOwn(doc.replays, id) ? (doc.replays[id] as { order?: { symbol?: string } }) : null
    return body && (params.get('symbol') === null || params.get('symbol') === body.order?.symbol) ? json(body) : null
  }
  return null
}
