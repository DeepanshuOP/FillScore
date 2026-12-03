import { textTime } from '../lib/format'

/**
 * The Status page (server features 2, step 5): the words for what the server measured. `describeSources` words
 * `GET /api/preflight/exchanges` (each venue as measured at the time on its own entry, and Binance's two governors: the market-data host and
 * the account API); `describeAccountStatus` words `GET /api/account/status` (the last successful sync per connection and the time of the last
 * measured order). Wording only: seconds and times are printed as served, nothing is computed, and there is no percentage and no uptime,
 * because nothing here is measured over time. A value that was not served is "insufficient data", never "reachable".
 */
export const STATUS_NOTE = 'These are readings taken when the page loaded, not a record over time.'

export type SourceState = 'reachable' | 'paused' | 'unreachable' | 'no-pause' | 'unknown'
export interface SourceRow { key: 'binance-market' | 'binance-account' | 'bybit' | 'okx'; name: string; state: SourceState; text: string; at: string | null; note: string | null }
export interface Sources { rows: SourceRow[]; unreadable: string | null }

interface Entry {
  exchange?: string; status?: string; checkedAt?: string; detail?: string; source?: string; pauseRemainingS?: number
  accountApi?: { paused?: boolean; pauseRemainingS?: number }
  storedPause?: { until?: string } | null
}

const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isSecs = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const UNKNOWN = (key: SourceRow['key'], name: string): SourceRow => ({ key, name, state: 'unknown', text: 'Insufficient data: not read.', at: null, note: null })

function venueRow(key: SourceRow['key'], name: string, e: Entry | undefined, binance: boolean): SourceRow {
  if (!e || typeof e.status !== 'string' || !isTime(e.checkedAt)) return UNKNOWN(key, name)
  const at = textTime(e.checkedAt)
  if (e.status === 'reachable') return { key, name, state: 'reachable', text: 'Reachable', at, note: null }
  if (binance && e.status === 'rate_limited' && isSecs(e.pauseRemainingS) && e.pauseRemainingS > 0) {
    return { key, name, state: 'paused', text: `Paused, ${e.pauseRemainingS} s left`, at,
      note: isTime(e.storedPause?.until) ? `This pause was stored before a restart and ends ${textTime(e.storedPause!.until!)}.` : null }
  }
  return { key, name, state: 'unreachable', text: 'Unreachable', at, note: typeof e.detail === 'string' ? e.detail : null }
}

export function describeSources(status: number | null, body: unknown): Sources {
  if (status === null) return { rows: [], unreadable: null }
  const list = (body as { exchanges?: unknown } | null)?.exchanges
  if (status !== 200 || !Array.isArray(list)) return { rows: [], unreadable: 'Insufficient data: the readings could not be taken.' }
  const by = (name: string) => (list as Entry[]).find((e) => e?.exchange === name)
  const binance = by('binance')
  const acct = binance?.accountApi
  const accountRow: SourceRow = !binance || !acct || typeof acct.paused !== 'boolean' || !isTime(binance.checkedAt)
    ? UNKNOWN('binance-account', 'Binance account API')
    : acct.paused && isSecs(acct.pauseRemainingS)
      ? { key: 'binance-account', name: 'Binance account API', state: 'paused', text: `Paused, ${acct.pauseRemainingS} s left`, at: textTime(binance.checkedAt), note: null }
      : { key: 'binance-account', name: 'Binance account API', state: 'no-pause', text: 'No pause held', at: textTime(binance.checkedAt),
          note: 'No request is sent to this host to probe it; this is the pause our signed calls hold.' }
  return {
    rows: [venueRow('binance-market', 'Binance market data', binance, true), accountRow, venueRow('bybit', 'Bybit', by('bybit'), false), venueRow('okx', 'OKX', by('okx'), false)],
    unreadable: null,
  }
}

const VENUE: Record<string, string> = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX' }
export interface ConnectionRow { key: string; name: string; text: string; note: string | null }
export interface AccountStatus {
  connections: ConnectionRow[]
  /** Said when the account has no connection. */
  empty: string | null
  measurement: string | null
  signedOut: string | null
  unreadable: string | null
}

export function describeAccountStatus(status: number | null, body: unknown): AccountStatus {
  const base: AccountStatus = { connections: [], empty: null, measurement: null, signedOut: null, unreadable: null }
  if (status === null) return base
  if (status === 401) return { ...base, signedOut: 'Sign in to see your connections and the time of your last measurement.' }
  const b = body as { connections?: unknown; lastMeasurementAt?: unknown } | null
  if (status !== 200 || !b || !Array.isArray(b.connections) || (b.lastMeasurementAt !== null && !isTime(b.lastMeasurementAt))) {
    return { ...base, unreadable: 'Insufficient data: the account status could not be read.' }
  }
  const connections: ConnectionRow[] = []
  for (const c of b.connections as Array<{ exchange?: string; status?: string; lastSyncAt?: unknown; lastSyncPartial?: unknown }>) {
    if (!c || typeof c.exchange !== 'string' || (c.lastSyncAt !== null && !isTime(c.lastSyncAt))) return { ...base, unreadable: 'Insufficient data: the account status could not be read.' }
    const text = c.lastSyncAt ? `Last successful sync ${textTime(c.lastSyncAt as string)}${c.lastSyncPartial ? ', in part' : ''}.` : 'No sync has finished.'
    connections.push({ key: c.exchange, name: VENUE[c.exchange] ?? c.exchange, text, note: c.status === 'needs_attention' ? 'The connection needs attention.' : null })
  }
  return {
    ...base, connections, empty: connections.length === 0 ? 'No exchange is connected.' : null,
    measurement: b.lastMeasurementAt ? `Last measurement ${textTime(b.lastMeasurementAt as string)}.` : 'No order has been measured.',
  }
}
