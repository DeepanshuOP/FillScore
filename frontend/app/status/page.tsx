import type { Metadata } from 'next'
import { MarketingNav } from '../components/marketing/MarketingNav'
import SiteFooter from '../components/SiteFooter'
import { StatusPanel } from './StatusPanel'

export const metadata: Metadata = { title: 'Status — FillScore', description: 'Binance, Bybit and OKX as measured now, and your account’s last sync and last measurement.' }

export default function StatusPage() {
  return (
    <>
      <MarketingNav />
      <div className="min-h-screen bg-ui-surface px-[var(--ui-gutter)] pt-24 pb-24">
        <main id="main" className="mx-auto max-w-[820px]">
          <h1 className="display-md text-ui-ink">Status</h1>
          <p className="mt-3 max-w-[60ch] text-[16px] text-ui-graphite">Whether Binance, Bybit and OKX answered, and how long Binance&rsquo;s pause has left. FillScore audits past execution; nothing here predicts or advises.</p>
          <StatusPanel />
        </main>
      </div>
      <SiteFooter />
    </>
  )
}
