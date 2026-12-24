import type { Metadata } from 'next'
import { MarketingNav } from '../components/marketing/MarketingNav'
import { HowItReads } from '../components/marketing/HowItReads'
import SiteFooter from '../components/SiteFooter'
import { siteFetch } from '../lib/demo/store'
import { serverApiBase } from '../lib/serverApiBase'
import { gradeView, type GradeView } from '../dashboard/headline'
import { gradeParts, type GradePart } from '../dashboard/scoreV2'
import { Button } from '../ui/v8/Button'

/** The measured grade of the demo the stamp shows (demo-moderate) and its parts, read on the server so the first paint carries them. Not cached
 *  under the e2e flag (its demo values change each run); a failed read is `null` and the page prints no stamp, never a made-up letter. */
async function demoGrade(): Promise<{ grade: GradeView | null; parts: GradePart[] | null }> {
  try {
    const r = await siteFetch(`${serverApiBase()}/audit/v2?userId=demo-moderate`, process.env.FILLSCORE_E2E ? { cache: 'no-store' } : { next: { revalidate: 600 } })
    const body = await r.json().catch(() => null)
    return { grade: gradeView(r.status, body), parts: gradeParts(r.status, body) }
  } catch {
    return { grade: null, parts: null }
  }
}

export const metadata: Metadata = { title: 'How it works — FillScore', description: 'How FillScore reads one order: the public prints, what the order cost, and the grade.' }

/** How it works (design v9): connecting in one sentence, then one order read in three steps, then the way into a finished audit. */
export default async function HowItWorksPage() {
  const { grade, parts } = await demoGrade()
  return (
    <>
      <MarketingNav />
      <main id="main" data-v8>
        <div className="s-rail">
          <header className="s-page-head">
            <h1 className="v8-display">How it works</h1>
            <p className="v8-lead">You connect a key that can only read. FillScore reads your past orders with it, and nothing else. A key that can trade or withdraw is refused.</p>
          </header>
          <HowItReads initialGrade={grade} initialParts={parts} />
          <section className="s-sec s-close" aria-labelledby="hiw-next">
            <h2 id="hiw-next" className="v8-display">See it on a finished audit.</h2>
            <div className="v8-hero-actions">
              <Button href="/demo" size="lg">Try the demo</Button>
              <Button href="/methodology" variant="secondary" size="lg">Read the methodology</Button>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
