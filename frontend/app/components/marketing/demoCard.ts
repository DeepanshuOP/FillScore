import { costParts, describeHeadline, gradeView, type CostPart, type GradeView, type Headline } from '../../dashboard/headline'
import { orderCountsOf, type OrderCounts } from '../../dashboard/ordersTable'
import { ruleBased } from '../../ui/v8/home/gradeTiles'
import { monthLabel } from '../../utils/periodLabel'

/** What one card of /demo prints. Every figure is copied from the API's answers; one that was not served is null. */
export interface DemoCard { counts: OrderCounts | null; headline: Headline | null; parts: CostPart[] | null; period: string | null; grade: GradeView | null; v1: ReturnType<typeof ruleBased> }

/** The three answers a card is read from. */
export const demoCardPaths = (id: string) => [`/audit/score?userId=${id}`, `/audit/orders-summary?userId=${id}`, `/audit/v2?userId=${id}`] as const

export function demoCard(score: unknown, orders: unknown, v2: { status: number; body: unknown } | null): DemoCard {
  const p = (score as { period?: { start: string; end: string } } | null)?.period
  return {
    counts: orderCountsOf(orders), headline: describeHeadline(orders, true), parts: costParts(orders),
    period: p ? monthLabel(p.start, p.end) : null, grade: v2 ? gradeView(v2.status, v2.body as Parameters<typeof gradeView>[1]) : null,
    v1: ruleBased(score),
  }
}
