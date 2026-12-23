import { scopeLine } from './askRecorded'

/**
 * The Home page's one-sentence header (design v5 step 5): whose account it is, the period and the number of orders. The period and the
 * count come from the server; a missing count is never printed as 0, and with no period the sentence is the plain one. A demo account
 * belongs to a synthetic trader, never to the reader (app polish, 2026-12-23).
 */
export function homeDescription(periodLabel: string | null, orders: number | null, isDemo: boolean): string {
  const whose = isDemo ? 'A synthetic trader’s account' : 'Your account'
  if (!periodLabel) return `${whose} at a glance.`
  return `${whose} at a glance: ${orders === null ? periodLabel : scopeLine(periodLabel, orders)}.`
}
