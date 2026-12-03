import type { GradeView, Headline } from './headline'
import { kpiTiles } from './tiles'
import { BPS_GLOSS } from './costsView'
import { Tile } from '../ui/blocks'

/** The four KPI tiles (two by two on a phone, four in a row from 1280 px). The values come from `kpiTiles`, which formats served figures.
 *  The Total cost tile carries the bps gloss as its info button (design v5 step 5: no floating gloss line on the page). */
export function KpiTiles({ headline, ordersBody, grade, band }: { headline: Headline | null; ordersBody: unknown; grade: GradeView | null; band: [number, number] | null }) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="kpi-tiles">
      {kpiTiles(headline, ordersBody, grade, band).map((t) => (
        <Tile key={t.id} label={t.label} value={t.value}
          sub={t.against ? <>{t.sub}{t.sub ? <br /> : null}<span data-testid={`against-${t.id}`}>{t.against}</span></> : t.sub} testid={t.id === 'total' ? 'home-total' : `tile-${t.id}`} info={t.id === 'total' ? BPS_GLOSS : undefined} />
      ))}
    </div>
  )
}
