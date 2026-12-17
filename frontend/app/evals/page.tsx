import type { Metadata } from 'next'
import { MarketingNav } from '../components/marketing/MarketingNav'
import SiteFooter from '../components/SiteFooter'
import { EvalsView } from './EvalsView'
import { RAG, RESULTS } from './data'

export const metadata: Metadata = {
  title: 'Evaluation — FillScore',
  description: 'What the offline evaluation of the AI review measured, from the committed result files, with each figure’s command, source files and date.',
}

/** Public and read-only. The figures are the committed result files of ml-service/evals/results; the page computes none. */
export default function EvalsPage() {
  return (
    <>
      <MarketingNav />
      <div className="min-h-screen bg-ui-surface px-[var(--ui-gutter)] pt-24 pb-24">
        <main id="main" className="mx-auto max-w-[1100px]">
          <h1 className="display-md text-ui-ink">Evaluation</h1>
          <p className="mt-3 max-w-[64ch] text-[16px] text-ui-graphite">
            What the offline evaluation of the AI review found, and what it did not. Every figure below is read from a result file committed with the code;
            each table names the command that produced it, its source files and its date. The numbers in a review are always computed by code, never by the model.
          </p>
          <div className="mt-10"><EvalsView results={RESULTS} rag={RAG} /></div>
        </main>
      </div>
      <SiteFooter />
    </>
  )
}
