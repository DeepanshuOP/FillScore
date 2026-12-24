import { siteFetch } from '../lib/demo/store'
import { serverApiBase } from '../lib/serverApiBase'
import { isAllowedDemoId } from '../utils/dashboardMode'
import { buildQuery } from '../utils/queryBuilder'
import { costByDayPath, costliestPath } from './cardPaths'

/**
 * The first figures of a demo account, fetched on the server (design v5 step 7). The three requests are the ones the browser makes
 * (`/audit/score`, `/audit/v2`, `/audit/orders-summary`), public for the three visible demo accounts, so no credential is involved.
 * Only those ids load here: any other id, a hidden demo or a real account returns null and the browser path runs as before. A score that
 * does not load returns null (the browser then fetches); a missing v2 or orders summary never blocks the page, as in the browser.
 */
export interface DemoInitial {
  userId: string
  audit: unknown
  v2: { status: number | null; body: unknown }
  orders: unknown
  /** Home and Costs only: the daily costs and the five costliest orders, so no card of the first screen waits for the browser. */
  days?: unknown
  costliest?: unknown
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>
const TIMEOUT_MS = 4000
/** The two cards' own reads never hold the page back for long: without them the page is complete and the cards load in the browser. */
const CARD_TIMEOUT_MS = 2000

/**
 * How long the server keeps a demo account's three answers (orders of 2026-12-03, step 4). In production this fetch comes from Vercel's
 * address, so every visitor's demo page load shares the backend's one bucket of 300 reads per 15 minutes, three reads per load. Demo data is
 * fixed; ten minutes bounds how long a replaced demo could show its old figures, and a new deploy changes the key (the commit) at once.
 */
export const DEMO_CACHE_WINDOW_MS = 10 * 60 * 1000

interface Entry { at: number; load: Promise<DemoInitial | null> }
export interface DemoCache { entries: Map<string, Entry> }
export const createDemoCache = (): DemoCache => ({ entries: new Map() })
const shared = createDemoCache()

/**
 * The cache key, or null when the cache is off: in tests, in the e2e run (its specs reshape the demo data between tests, so a kept answer
 * would be wrong there), and whenever the deploy's commit is unknown (without it a new deploy could not be told from the old one).
 */
function cacheKey(userId: string, vars: Record<string, string | undefined>): string | null {
  const commit = vars.VERCEL_GIT_COMMIT_SHA?.trim()
  if (vars.NODE_ENV === 'test' || vars.FILLSCORE_E2E || !commit) return null
  return `${commit}:${userId}`
}

export async function loadDemoInitial(
  userId: string | null | undefined,
  fetcher: Fetcher = siteFetch,   // the stored demo answers: no wait for a sleeping API
  vars: Record<string, string | undefined> = process.env,
  cache: DemoCache = shared,
  now: () => number = Date.now,
  /** Also read what the cards of Home and Costs show. */
  cards = false,
): Promise<DemoInitial | null> {
  if (!isAllowedDemoId(userId ?? null)) return null
  const base = cacheKey(userId!, vars)
  const key = base && cards ? `${base}:cards` : base
  if (key === null) return fetchDemoInitial(userId!, fetcher, vars, cards)
  const hit = cache.entries.get(key)
  if (hit && now() - hit.at < DEMO_CACHE_WINDOW_MS) return hit.load
  // the pending read is stored, so loads that arrive together share it; a read that did not load is dropped, never kept
  const load = fetchDemoInitial(userId!, fetcher, vars, cards)
  const entry: Entry = { at: now(), load }
  cache.entries.set(key, entry)
  // (a score that did not load, a v2 that answered with a server error, an orders summary that did not come: a failure of the moment)
  void load.then((r) => {
    const whole = r !== null && r.v2.status !== null && r.v2.status < 500 && r.orders !== null && (!cards || (r.days !== null && r.costliest !== null))
    if (!whole && cache.entries.get(key) === entry) cache.entries.delete(key)
  })
  return load
}

async function fetchDemoInitial(userId: string, fetcher: Fetcher, vars: Record<string, string | undefined>, cards: boolean): Promise<DemoInitial | null> {
  const base = serverApiBase(vars)
  const q = buildQuery('demo', userId!)
  // no-store: the browser path never cached these answers, and a cached copy would show a demo's old figures after its data changes
  const get = (path: string, ms = TIMEOUT_MS) => fetcher(`${base}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(ms) })
  const bodyOf = (path: string, ms?: number) => get(path, ms).then(async (r) => (r.ok ? await r.json().catch(() => null) : null)).catch(() => null)
  try {
    const [score, v2, orders, days, costliest] = await Promise.all([
      get(`/audit/score${q}`),
      get(`/audit/v2${q}`).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) })).catch(() => ({ status: 500, body: null })),
      bodyOf(`/audit/orders-summary${q}`),
      cards ? bodyOf(costByDayPath(q), CARD_TIMEOUT_MS) : null,
      cards ? bodyOf(costliestPath(q), CARD_TIMEOUT_MS) : null,
    ])
    if (!score.ok) return null
    return { userId: userId!, audit: await score.json(), v2, orders, ...(cards ? { days, costliest } : {}) }
  } catch {
    return null
  }
}
