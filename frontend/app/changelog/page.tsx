import type { Metadata } from 'next'
import { MarketingNav } from '../components/marketing/MarketingNav'
import SiteFooter from '../components/SiteFooter'
import { ChangelogBody } from './ChangelogBody'

export const metadata: Metadata = { title: 'Changelog — FillScore', description: 'Product changes, and every scoring and measurement version with its date, what changed and its hash.' }

export default function ChangelogPage() {
  return (
    <>
      <MarketingNav />
      <div className="min-h-screen bg-ui-surface px-[var(--ui-gutter)] pt-24 pb-24">
        <main id="main" className="mx-auto max-w-[820px]"><ChangelogBody /></main>
      </div>
      <SiteFooter />
    </>
  )
}
