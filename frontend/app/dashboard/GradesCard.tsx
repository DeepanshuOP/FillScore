import type { ReactNode } from 'react'
import { ConnectAction } from '../components/ConnectPrompt'
import { Card, GradeRange } from '../ui/blocks'
import { EmptyState } from '../ui/EmptyState'
import { GradeStamp } from '../ui/GradeStamp'
import type { GradeView } from './headline'

/** A letter with its score, as served. One ink for every letter: a grade is never a traffic light. */
function Figure({ letter, score }: { letter: string; score: number }) {
  return (
    <p className="flex items-baseline gap-2.5 text-ui-ink">
      <span className="font-display text-[44px] leading-none">{letter}</span>
      <span><span className="text-[18px] font-semibold tabular-nums">{score.toFixed(1)}</span><span className="text-[14px] text-ui-graphite"> of 100</span></span>
    </p>
  )
}

/**
 * The two published grades side by side (app polish, 2026-12-23; invariant I4): the measured grade (scoring v2) and the earlier
 * rule-based grade (scoring v1, locked). Both are served; neither is recomputed for a period, and the card says so. The measured one is
 * printed as the stamp, so the current score leads.
 */
export function GradesCard({ grade, band, v1, windowed, isDemo, stampPeriod, className, footer }: {
  grade: GradeView | null; band: [number, number] | null; v1: { grade: string | null | undefined; score: number | null | undefined }
  /** A period is chosen: the grades still cover the whole history. */
  windowed: boolean
  isDemo: boolean
  /** The period named on the stamp: the whole history the grade was measured over. */
  stampPeriod: string
  className?: string
  footer?: ReactNode
}) {
  const g = grade
  return (
    <Card title={windowed ? 'Grades (whole history)' : 'Grades'} id="grade" testid="grade-card" className={className}
      sentence={g?.kind === 'graded' ? 'Two scores that measure different things. Neither replaces the other.' : (g?.text ?? 'Not computed yet.')}>
      {g?.kind === 'graded' ? (
        <div className="grid gap-5 sm:grid-cols-2 sm:divide-x sm:divide-ui-rule">
          <div className="flex min-w-0 flex-col gap-3 sm:pr-5" data-testid="tile-grade">
            <h3 className="text-[14px] font-medium text-ui-ink">Measured grade{windowed ? <span className="sr-only"> (whole history)</span> : null}</h3>
            <GradeStamp grade={g.letter} score={g.score} period={stampPeriod} version={g.scoringVersion} size="sm" className="self-start" />
            {band ? <GradeRange score={g.score} band={band} /> : null}
            <p className="text-[13px] leading-snug text-ui-graphite">{band ? `Range from the measurement: ${band[0].toFixed(1)} to ${band[1].toFixed(1)}. ` : ''}Score version {g.scoringVersion.replace(/^v/, '')}.</p>
          </div>
          {v1.grade && typeof v1.score === 'number' ? (
            <div className="flex min-w-0 flex-col gap-3 border-t border-ui-rule pt-5 sm:border-t-0 sm:pt-0" data-testid="v1-grade">
              <h3 className="text-[14px] font-medium text-ui-ink">Earlier rule-based grade</h3>
              <Figure letter={v1.grade} score={v1.score} />
              <p className="text-[13px] leading-snug text-ui-graphite">Scoring v1, published and locked.</p>
            </div>
          ) : null}
        </div>
      ) : <EmptyState title="No grade yet" action={isDemo ? undefined : <ConnectAction />}>The measured grade is computed after the orders are synced and measured.</EmptyState>}
      {footer}
    </Card>
  )
}
