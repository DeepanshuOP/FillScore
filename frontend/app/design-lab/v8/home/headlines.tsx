import { InlineChip } from '../../../ui/v8/InlineChip'
import type { InspectorManifest } from '../../../ui/v8/inspector/inspectorModel'

/**
 * The hero headline (v8.1: the former variant a; b and c are kept as history in docs/design/v8/REVIEW.md). Every figure in the chip is a
 * string from the manifest (`headlines.test.tsx` checks that this file holds no digit at all, so no number can be written by hand
 * here). Past tense; no advice.
 *
 * Two lines at 1440: "Every fill has a cost [chip]" / "your exchange never showed.". The chip has two parts, a mini tape of the fill's
 * minute and the effective cost of the fill, and it sits in one no-break element with "cost" so it can never wrap away from the word.
 */
export type Spark = { w: number; h: number; points: Array<[number, number]>; marker: [number, number] | null }

function CostChip({ s, figure }: { s: Spark; figure: string }) {
  const d = s.points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  return (
    <InlineChip graphic label={`effective cost of the demo fill, ${figure}`}>
      <svg className="v8-sparkline" viewBox={`0 0 ${s.w} ${s.h}`} preserveAspectRatio="none" aria-hidden="true" style={{ width: '1.2em', height: '0.5em' }}>
        <path d={d} />
        {s.marker ? <circle cx={s.marker[0]} cy={s.marker[1]} r="3.2" /> : null}
      </svg>
      <i className="v8-chip-sep" />
      <span className="v8-chip-in">{figure}</span>
    </InlineChip>
  )
}

export function Headline({ m, spark }: { m: InspectorManifest; spark: Spark }) {
  const figure = `${m.figures.text.effective.bps} bps`
  return (
    <>
      <span className="v8-hl-line">Every fill has a <span className="v8-hl-glue">cost <CostChip s={spark} figure={figure} /></span></span>{' '}
      <span className="v8-hl-line">your exchange never showed.</span>
    </>
  )
}

export const SUBLINE = 'FillScore measures what each past fill cost against the public prints of the same second.'
