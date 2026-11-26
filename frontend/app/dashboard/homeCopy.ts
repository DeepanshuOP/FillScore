import { scopeLine } from './askRecorded'

/**
 * The Home page's one-sentence header (design v5 step 5): the period and the number of orders move here from the floating line under the
 * tiles. Both come from the server (the audit's period, the orders-summary count); a missing count is never printed as 0, and with no
 * period the sentence is the plain one.
 */
export function homeDescription(periodLabel: string | null, orders: number | null): string {
  if (!periodLabel) return 'Your account at a glance.'
  return `Your account at a glance: ${orders === null ? periodLabel : scopeLine(periodLabel, orders)}.`
}
