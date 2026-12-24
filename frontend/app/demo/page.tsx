import type { Metadata } from 'next'
import { MarketingNav } from '../components/marketing/MarketingNav'
import { DemoChoice } from '../components/marketing/DemoChoice'
import { demoCard, demoCardPaths, type DemoCard } from '../components/marketing/demoCard'
import SiteFooter from '../components/SiteFooter'
import { demoBody, storedAnswersOn } from '../lib/demo/store'
import { DEMO_PROFILES } from '../utils/demoProfiles'

export const metadata: Metadata = { title: 'Demo — FillScore', description: 'Three synthetic traders on real public prices. Pick one to open its audit.' }

/** The three cards' figures from the stored demo answers; null where those are off (the browser then reads them). */
function storedCards(): Record<string, DemoCard> | null {
  if (!storedAnswersOn()) return null
  return Object.fromEntries(DEMO_PROFILES.map(({ id }) => {
    const [score, orders, v2] = demoCardPaths(id).map(demoBody)
    return [id, demoCard(score, orders, { status: 200, body: v2 })]
  }))
}

/** The demo entry: both "Demo" and "Open the demo" in the top bar lead here, so the choice of trader is never skipped. */
export default function DemoPage() {
  return (
    <>
      <MarketingNav />
      <main id="main" data-v8>
        <div className="s-rail">
          <header className="s-page-head">
            <h1 className="v8-display">Pick a trader to open.</h1>
            <p className="v8-lead">Three synthetic traders. Their trading behaviour is generated; every fill price comes from real public trades. Each card opens that trader&rsquo;s audit.</p>
          </header>
          <div className="s-demo"><DemoChoice initial={storedCards()} /></div>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
