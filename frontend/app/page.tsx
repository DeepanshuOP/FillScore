import { MarketingNav } from './components/marketing/MarketingNav'
import { ReceiptHero } from './components/marketing/ReceiptHero'
import { LandingSteps } from './components/marketing/LandingSteps'
import { DemoCards } from './components/marketing/DemoCards'
import SiteFooter from './components/SiteFooter'
import { PRINT_KEY } from './components/marketing/printKey'

/** Arms the receipt's print before paint (landing.css): first visit of this session, motion allowed. Without script the finished receipt shows. */
const ARM_PRINT = `try{if(!sessionStorage.getItem('${PRINT_KEY}')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('fs-print')}catch(e){}`

/**
 * The landing page of design v5: the hero (the headline and one sentence on the left, the receipt of one demo order on the right,
 * printing in line by line once per visit), the three steps, the demo strip and the footer.
 */
export default function Home() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: ARM_PRINT }} />
      <MarketingNav />
      <main id="main">
        <ReceiptHero />
        <LandingSteps />
        <DemoCards />
      </main>
      <SiteFooter />
    </>
  )
}
