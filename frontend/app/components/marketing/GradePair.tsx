import type { ReactNode } from 'react'

export interface PairedGrade { letter: string; score: string }

/**
 * The two published grades of a demo account side by side, on /demo and on the home (order of 2026-12-24): the measured score leads with its
 * number, because the three letters are the same, and the earlier rule-based grade (scoring v1, locked) stands beside it. Both are copied
 * from served data and neither is recomputed. `earlier`: the v1 grade was published for the trades the account had before it was rebuilt.
 */
export function GradePair({ measured, version, v1, earlier, children }: {
  measured: PairedGrade | null; version: string; v1: PairedGrade | null; earlier: boolean; children?: ReactNode
}) {
  return (
    <dl className="s-grades">
      <div data-testid="pair-measured">
        <dt>Measured score</dt>
        <dd><Figure grade={measured} /></dd>
        <dd>{children ?? (measured ? `Scoring ${version.replace(/^v/, '')}` : null)}</dd>
      </div>
      <div data-testid="pair-v1">
        <dt>Earlier v1 grade</dt>
        <dd><Figure grade={v1} /></dd>
        <dd>{v1 ? `Rule-based${earlier ? ', earlier trades' : ''}` : null}</dd>
      </div>
    </dl>
  )
}

function Figure({ grade }: { grade: PairedGrade | null }) {
  if (!grade) return <>not computed</>
  return <><b>{grade.score}</b> of 100, grade <strong>{grade.letter}</strong></>
}
