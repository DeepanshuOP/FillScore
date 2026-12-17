import { describeHeadline, gradeView, type GradeView, type Headline } from '../../dashboard/headline'
import saved from './saved/demo-cards.json'

/**
 * The saved copy of the three demo cards (design v6, DIRECTION.md 5.3): the served answers of the public demos, saved once with
 * their date and read through the same view models as the live cards. It is shown only labelled as saved, and only when the live
 * answer has not arrived after 8 s. It is measured data with a date, never a made-up value.
 */
export const SAVED_AT: string = saved.savedAt
export const SAVED_SOURCE: string = saved.source

export interface CardData { grade: GradeView | null; headline: Headline | null }

export function savedCards(): Record<string, CardData> {
  const out: Record<string, CardData> = {}
  for (const [id, a] of Object.entries(saved.accounts)) {
    out[id] = { grade: gradeView(200, a.v2), headline: describeHeadline(a.ordersSummary, true) }
  }
  return out
}
