import Link from 'next/link'
import { cn } from '../../../lib/utils'

/** The sentence of the sample data (server features 2, step 2): printed on every page while a signed-in account looks at a demo account. */
export const SAMPLE_SENTENCE = 'Sample data: synthetic trader, real prices. Your own data is not shown.'

/**
 * The provenance banner (design v5, PROPOSAL §3.6; invariant I5): a full-width 14 px line at the top of every app page that does
 * not show the user's own exchange data. A demo reads "Demo account · synthetic trader, real Binance prices · read-only"; a signed-in
 * account that opened the sample data (`sample`) reads the sample sentence with a link back to its own data; a page
 * with no stored data source (the exchange-export check) says where its figures come from. Anything that is not stated to be the
 * user's own data is shown as such: an unknown source never hides the banner and never reads as "your data".
 * `real-user` data shows no banner (its source is the small "Your exchange data" label in the page header).
 */
export function ProvenanceBanner({ dataSource, sourceText, sample, className }: { dataSource: 'synthetic-demo' | 'real-user' | null; sourceText: string | null; sample?: { backHref: string } | null; className?: string }) {
  if (dataSource === 'real-user') return null
  const demo = dataSource === 'synthetic-demo'
  if (!demo && !sourceText) return null
  return (
    <div data-testid="provenance-banner" data-source={demo ? 'synthetic-demo' : 'file'} data-sample={demo && sample ? 'true' : undefined}
      className={cn('border-b border-ui-banner-border bg-ui-banner px-[var(--ui-gutter)] py-2 text-[14px] leading-snug text-ui-banner-text', demo && sample && 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1', className)}>
      {demo && sample ? (
        <>
          <span>{SAMPLE_SENTENCE}</span>
          <Link href={sample.backHref} data-testid="sample-back" className="inline-flex items-center font-semibold text-ui-banner-text underline underline-offset-4 pointer-coarse:min-h-11">Back to your data</Link>
        </>
      ) : demo ? (<><strong className="font-semibold">Demo account</strong> · synthetic trader, real Binance prices · read-only</>) : sourceText}
    </div>
  )
}
