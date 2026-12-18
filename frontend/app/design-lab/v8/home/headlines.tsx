import type { ReactNode } from 'react'
import { InlineChip } from '../../../ui/v8/InlineChip'
import type { InspectorManifest } from '../../../ui/v8/inspector/inspectorModel'

/**
 * The hero headline, three variants. Every figure in a chip is a string from the manifest (`headlines.test.tsx` checks that this file
 * holds no digit at all, so no number can be written by hand here). Past tense; no advice.
 */
export type Spark = { w: number; h: number; points: Array<[number, number]>; marker: [number, number] | null }

function SparkChip({ s }: { s: Spark }) {
  const d = s.points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  return (
    <InlineChip graphic label="Price tape of the minute around the fill, one line">
      <svg className="v8-sparkline" viewBox={`0 0 ${s.w} ${s.h}`} preserveAspectRatio="none" aria-hidden="true" style={{ width: '1.6em', height: '0.62em' }}>
        <path d={d} />
        {s.marker ? <circle cx={s.marker[0]} cy={s.marker[1]} r="3.2" /> : null}
      </svg>
    </InlineChip>
  )
}

export function headlines(m: InspectorManifest, spark: Spark): Record<'a' | 'b' | 'c', ReactNode> {
  const eff = `${m.figures.text.effective.bps} bps`
  const prints = m.source.prints.toLocaleString('en-US')
  return {
    a: <>Every fill <SparkChip s={spark} /> has a cost <InlineChip label={eff}>{eff}</InlineChip> your exchange never showed.</>,
    b: <>One fill, <SparkChip s={spark} /> one mid, and <InlineChip label={eff}>{eff}</InlineChip> between them.</>,
    c: <>Every past fill, held against <InlineChip label={`${prints} prints`}>{prints} prints</InlineChip> of its own day.</>,
  }
}

export const SUBLINE = 'FillScore measures what each past fill cost against the public prints of the same second.'
