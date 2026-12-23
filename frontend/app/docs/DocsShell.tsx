import { MarketingNav } from '../components/marketing/MarketingNav'
import SiteFooter from '../components/SiteFooter'
import { DocsNav } from './DocsNav'
import { OnThisPage } from './OnThisPage'

/** The docs shell (design v9): the documents on the left, the text at 16 px in the middle, the sections of the open document on the right.
 *  The two documents outside /docs (Methodology, Evaluation) use it too. `wide` gives the third column to the text, for wide tables. */
export function DocsShell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <>
      <MarketingNav />
      <div data-v8 className="d-shell" data-wide={wide ? 'true' : undefined}>
        <DocsNav />
        <main id="main" className="d-main">{children}</main>
        {wide ? null : <OnThisPage />}
      </div>
      <SiteFooter />
    </>
  )
}
