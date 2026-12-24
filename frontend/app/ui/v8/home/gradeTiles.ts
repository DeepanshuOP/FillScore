/**
 * Design v8.1 item 9. The app Home shows the measured grade (scoring v2). The rule-based grade (scoring v1, frozen) is a different score of
 * a different method, so where both stand on the page each says which it is: "Measured grade, scoring 2.3.0" and "Rule-based grade, v1,
 * frozen". Labels and the second tile are made here from served fields; neither value is recomputed or changed. The shared tile builder
 * (`dashboard/tiles.ts`) is the production page's and is not touched.
 */
import type { GradeView } from '../../../dashboard/headline'
import type { TileSpec } from '../../../dashboard/tiles'

export type GradeTileId = TileSpec['id'] | 'grade-v1'
export type V8Tile = Omit<TileSpec, 'id'> & { id: GradeTileId }

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The rule-based grade as the score route served it: the letter and the average fill score, or null when either is missing. */
export function ruleBased(score: unknown): { letter: string; score: number; earlier: boolean } | null {
  const s = score as { fillGrade?: unknown; avgFillScore?: unknown; v1Computed?: unknown } | null
  if (!s || typeof s.fillGrade !== 'string' || s.fillGrade === '' || !fin(s.avgFillScore)) return null
  // a rebuilt demo: the stored v1 audit describes the earlier trades (routes/audit.ts: `v1Computed` false)
  return { letter: s.fillGrade, score: s.avgFillScore, earlier: s.v1Computed === false }
}

export function withGradeLabels(tiles: TileSpec[], grade: GradeView | null, score: unknown): V8Tile[] {
  const suffix = (label: string) => (label.endsWith(' (whole history)') ? ' (whole history)' : '')
  const out: V8Tile[] = tiles.map((t) => {
    if (t.id !== 'grade') return t
    const version = grade && grade.kind === 'graded' ? grade.scoringVersion.replace(/^v/, '') : ''
    return {
      ...t,
      label: `Measured grade${version ? `, scoring ${version}` : ''}${suffix(t.label)}`,
      // the version is in the label now: "measured (score 2.3.0)" leaves the note, the rest of it is as served
      ...(t.sub ? { sub: t.sub.replace(/, measured \(score [^)]*\)/, '') } : {}),
    }
  })
  const v1 = ruleBased(score)
  if (v1 && out.some((t) => t.id === 'grade')) {
    out.push({ id: 'grade-v1', label: 'Rule-based grade, v1, frozen', value: `${v1.letter}, ${v1.score.toFixed(1)}`, sub: v1.earlier ? 'of 100, published grade of the earlier data' : 'of 100' })
  }
  return out
}
