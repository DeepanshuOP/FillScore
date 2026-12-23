import { bps } from '../../lib/format'
import type { RankRow } from '../../dashboard/rankingsView'
import { niceDomain, niceTicks } from './ticks'

/**
 * Comparisons (design v5, PROPOSAL §5 and §6): one horizontal bar per group, from the zero line to the group's median execution
 * cost, with a whisker over its 90% interval. Group names on the left; the value and the order count in a column of their own on the
 * right. That column has one width on every row and on the axis, so all rows share one zero line and no figure ever lies on a mark.
 * Every value is served (`/audit/rankings`); the SVG only maps them to positions. Ticks are round values; the axis title is
 * HTML under the plot, so it never overlaps a tick. A bar differs from its whisker by shape, not colour alone.
 */
const ROW = 52
const MID = ROW / 2
const GRID = 'grid grid-cols-[minmax(64px,110px)_minmax(0,1fr)_84px] gap-4'
const pos = (v: number, lo: number, hi: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(3)}%`

export function CompareBars({ rows, level }: { rows: RankRow[]; level: number }) {
  const [lo, hi] = niceDomain(Math.min(...rows.map((r) => r.low)), Math.max(...rows.map((r) => r.high)))
  const ticks = niceTicks(lo, hi)
  const pct = Math.round(level * 100)
  return (
    <figure className="m-0 flex flex-col gap-2" data-testid="compare-bars" aria-label={`Median execution cost per group with a ${pct}% interval`}>
      <ol className="flex flex-col">
        {rows.map((r) => (
          <li key={r.key} className={`${GRID} items-center border-b border-ui-rule`} style={{ height: ROW }}>
            <span className="truncate text-[14px] font-medium text-ui-ink" title={r.key}>{r.key}</span>
            <svg width="100%" height={ROW} style={{ overflow: 'visible' }} role="img" aria-label={`${r.key}: median ${bps(r.median)}, ${pct}% interval ${bps(r.low)} to ${bps(r.high)}${r.tie ? `, ${r.tie}` : ''}`}>
              {ticks.map((t) => <line key={t} x1={pos(t, lo, hi)} x2={pos(t, lo, hi)} y1="0" y2={ROW} stroke="var(--ui-grid)" />)}
              <line x1={pos(0, lo, hi)} x2={pos(0, lo, hi)} y1="0" y2={ROW} stroke="var(--ui-axis)" strokeWidth="1.5" />
              <rect x={pos(Math.min(0, r.median), lo, hi)} width={`${((Math.abs(r.median) / (hi - lo)) * 100).toFixed(3)}%`} y={MID - 7} height="14" rx="3" fill="var(--ui-cost-execution)" className="fa-growbar" style={{ transformOrigin: r.median < 0 ? '100% 50%' : '0% 50%' }} />
              <line x1={pos(r.low, lo, hi)} x2={pos(r.high, lo, hi)} y1={MID} y2={MID} stroke="var(--ui-ink)" strokeWidth="2" />
              <line x1={pos(r.low, lo, hi)} x2={pos(r.low, lo, hi)} y1={MID - 6} y2={MID + 6} stroke="var(--ui-ink)" strokeWidth="2" />
              <line x1={pos(r.high, lo, hi)} x2={pos(r.high, lo, hi)} y1={MID - 6} y2={MID + 6} stroke="var(--ui-ink)" strokeWidth="2" />
            </svg>
            <span className="text-right leading-tight tabular-nums">
              <span className="block text-[14px] font-semibold text-ui-ink">{bps(r.median)}</span>
              <span className="block text-[12px] text-ui-graphite">{r.n} orders</span>
            </span>
          </li>
        ))}
      </ol>
      <div className={GRID} aria-hidden="true">
        <span />
        <div className="relative h-4">
          {/* on a phone every second number is left out, counted from zero, so two never touch; the lines all stay */}
          {ticks.map((t, i) => <span key={t} className={`absolute -translate-x-1/2 text-[12px] tabular-nums text-ui-graphite ${(i - ticks.indexOf(0)) % 2 ? 'hidden sm:block' : ''}`} style={{ left: pos(t, lo, hi) }}>{String(t).replace('-', '−')}</span>)}
        </div>
      </div>
      <p className="text-center text-[12px] text-ui-graphite">Median execution cost (bps). The whisker is the {pct}% interval.</p>
    </figure>
  )
}
