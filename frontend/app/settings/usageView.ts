import { count, textTime } from '../lib/format'

/**
 * Settings > Usage: the AI review allowance, worded from what `GET /ml/agents/council/budget` serves. Wording only: the service
 * counts (a full review is 9 units, a short one 1) and this file never adds, divides or estimates. A limit that is off arrives as
 * `null` and prints no figure. An answer that is not the expected shape is "insufficient data", never a zero.
 */
interface Block { unitsLeft: number; deepLeft: number; quickLeft: number }

const isBlock = (v: unknown): v is Block => {
  const b = v as Record<string, unknown> | null
  return !!b && typeof b === 'object' && ['unitsLeft', 'deepLeft', 'quickLeft'].every((k) => typeof b[k] === 'number' && Number.isFinite(b[k] as number))
}

export function allowanceLines(status: number | null, body: unknown): string[] {
  if (status === null) return []
  const unreadable = ['Insufficient data: the allowance could not be read.']
  const b = body as { account?: unknown; day?: unknown; demo?: unknown } | null
  if (status !== 200 || !b || typeof b !== 'object' || !('account' in b) || !('day' in b)) return unreadable
  if (b.account !== null && !isBlock(b.account)) return unreadable
  if (b.day !== null && !isBlock(b.day)) return unreadable
  if (b.demo === true) return ['Demo accounts run no review on request.']
  const words = (x: Block) => `${count(x.deepLeft, 'full review')} or ${count(x.quickLeft, 'short review')}`
  const lines: string[] = []
  if (b.account) lines.push(`This account can start ${words(b.account as Block)} now.`)
  if (b.day) lines.push(`The daily allowance for all accounts has room for ${words(b.day as Block)}.`)
  return lines.length ? lines : ['No review limit is set for this account or for the day.']
}

/** Where a refused question links to: Settings > Usage (server features 2, step 4). */
export const USAGE_HREF = '/app/settings?section=usage'

const isNat = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
const unit = (n: number) => count(n, 'unit')

/**
 * The units used, as the service serves them in `used` (config/budget.py): this account today, this account in the last hour against its
 * limit, all accounts today against the day's limit. Printed as served; a limit that is off has no line; an answer without `used` has none.
 */
export function usedLines(status: number | null, body: unknown): string[] {
  if (status !== 200) return []
  const b = body as { used?: { account?: unknown; day?: unknown; accountToday?: unknown; askUnits?: unknown }; units?: { deep?: unknown; quick?: unknown } } | null
  const u = b?.used
  if (!u || typeof u !== 'object') return []
  const today = (u.accountToday as { unitsUsed?: unknown } | null)?.unitsUsed
  if (!isNat(today)) return []
  const pair = (v: unknown) => { const x = v as { unitsUsed?: unknown; unitsLimit?: unknown } | null; return x && isNat(x.unitsUsed) && isNat(x.unitsLimit) ? x : null }
  const acc = pair(u.account)
  const day = pair(u.day)
  const lines = [`This account used ${unit(today)} today.`]
  if (acc) lines.push(`In the last hour this account used ${acc.unitsUsed} of ${acc.unitsLimit} units.`)
  if (day) lines.push(`All accounts used ${day.unitsUsed} of ${day.unitsLimit} units today.`)
  const k = b?.units
  // the sentence says "One unit is a short review": printed only when the service says a short review is 1 unit (reviewer, Phase A)
  if (k && isNat(k.deep) && k.quick === 1 && isNat(u.askUnits)) {
    lines.push(`One unit is a short review, ${count(u.askUnits, 'unit')} an Ask question and ${count(k.deep, 'unit')} a full review.`)
  }
  return lines
}

export const COUNTING_NOTE = 'Counting began the day these counts were added; use before that day is not in them.'

export interface UsageRow { key: string; label: string; today: string; month: string }
export interface UsageRows { rows: UsageRow[]; monthLabel: string | null; asOf: string | null; note: string | null; unreadable: string | null }

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const KINDS: Array<[string, string]> = [['syncs', 'Syncs'], ['signedReports', 'Signed reports'], ['apiKeyCalls', 'API key calls'], ['exportChecks', 'Checked exports']]

/** The server's counts of the account's own use (`GET /api/account/usage`), printed as served with the month and the time of the reading. */
export function usageRows(status: number | null, body: unknown): UsageRows {
  const none = (unreadable: string | null): UsageRows => ({ rows: [], monthLabel: null, asOf: null, note: null, unreadable })
  if (status === null) return none(null)
  const bad = none('Insufficient data: the usage counts could not be read.')
  const b = body as Record<string, unknown> | null
  if (status !== 200 || !b || typeof b !== 'object') return bad
  const m = typeof b.month === 'string' ? /^(\d{4})-(\d{2})$/.exec(b.month) : null
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12 || typeof b.asOf !== 'string' || Number.isNaN(Date.parse(b.asOf))) return bad
  const rows: UsageRow[] = []
  for (const [key, label] of KINDS) {
    const c = b[key] as { today?: unknown; month?: unknown } | null
    if (!c || !isNat(c.today) || !isNat(c.month)) return bad
    rows.push({ key, label, today: String(c.today), month: String(c.month) })
  }
  return { rows, monthLabel: `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`, asOf: textTime(b.asOf), note: COUNTING_NOTE, unreadable: null }
}
