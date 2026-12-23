import type { Metadata } from 'next'
import { DocsShell } from '../docs/DocsShell'
import { EvalsView } from './EvalsView'
import { RAG, RESULTS } from './data'

export const metadata: Metadata = {
  title: 'Evaluation — FillScore',
  description: 'What the offline evaluation of the AI review measured, from the committed result files, with each figure’s command, source files and date.',
}

/** Public and read-only. The figures are the committed result files of ml-service/evals/results; the page computes none. */
export default function EvalsPage() {
  return (
    <DocsShell wide>
      <div className="d-prose">
        <h1>Evaluation</h1>
        <p>
          What the offline evaluation of the AI review found, and what it did not. Every figure below is read from a result file committed with the code;
          each table names the command that produced it, its source files and its date. The numbers in a review are always computed by code, never by the model.
        </p>
      </div>
      <div className="mt-12"><EvalsView results={RESULTS} rag={RAG} /></div>
    </DocsShell>
  )
}
