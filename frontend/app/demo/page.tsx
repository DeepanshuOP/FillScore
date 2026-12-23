import type { Metadata } from 'next'
import { MarketingNav } from '../components/marketing/MarketingNav'
import { DemoChoice } from '../components/marketing/DemoChoice'
import SiteFooter from '../components/SiteFooter'

export const metadata: Metadata = { title: 'Demo — FillScore', description: 'Three synthetic traders on real public prices. Pick one to open its audit.' }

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
          <div className="s-demo"><DemoChoice /></div>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
