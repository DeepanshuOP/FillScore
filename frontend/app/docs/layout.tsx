import { MarketingNav } from '../components/marketing/MarketingNav'
import SiteFooter from '../components/SiteFooter'
import { DocsNav } from './DocsNav'
import { OnThisPage } from './OnThisPage'

/** The docs shell (design v9): the documents on the left, the text at 16 px in the middle, the sections of the open document on the right. */
export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MarketingNav />
      <div data-v8 className="d-shell">
        <DocsNav />
        <main id="main" className="d-main">{children}</main>
        <OnThisPage />
      </div>
      <SiteFooter />
    </>
  )
}
