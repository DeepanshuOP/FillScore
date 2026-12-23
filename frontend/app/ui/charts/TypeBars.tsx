import type { TypeRowView } from '../../dashboard/costsView'
import type { StripKey } from '../../dashboard/costStrip'
import { count, money } from '../../lib/format'
import { PART_FILL } from '../blocks'

/**
 * "By order type" (app polish, 2026-12-23): one bar per type on one shared scale, stacked in the cost colours, so the two types can be
 * compared by length. Plain HTML in the server's first paint. A part that is not positive (a price improvement) has no width; its dollars
 * are in the table under the bars. The widths are layout over served values; no printed figure comes from here.
 */
const PARTS: Array<{ key: 'fees' | 'unfilled' | 'execution'; part: StripKey }> = [{ key: 'fees', part: 'fees' }, { key: 'unfilled', part: 'missed' }, { key: 'execution', part: 'execution' }]
const up = (r: TypeRowView) => PARTS.reduce((s, p) => s + Math.max(r[p.key], 0), 0)

export function TypeBars({ rows }: { rows: TypeRowView[] }) {
  const longest = Math.max(...rows.map(up))
  return (
    <ul className="flex flex-col gap-4" data-testid="type-bars">
      {rows.map((r) => (
        <li key={r.type} className="flex flex-col gap-1.5">
          <p className="flex justify-between gap-3 text-[14px]"><span className="font-medium text-ui-ink">{r.type}</span><span className="text-ui-graphite">{count(r.orders, 'order')}</span></p>
          <div className="flex h-5 gap-[2px] overflow-hidden rounded-[5px] bg-ui-overlay" role="img" aria-label={`${r.type}: ${money(r.fees)} fees, ${money(r.unfilled)} unfilled (modelled), ${money(r.execution)} execution`}>
            {longest > 0 ? PARTS.filter((p) => r[p.key] > 0).map((p) => <div key={p.key} className={`h-full ${PART_FILL[p.part]}`} style={{ width: `${(r[p.key] / longest) * 100}%` }} />) : null}
          </div>
        </li>
      ))}
    </ul>
  )
}
