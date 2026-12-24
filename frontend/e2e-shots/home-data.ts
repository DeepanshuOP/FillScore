/**
 * Cuts the figures of the public home from the committed offline demo build (ml-service/demo_v2/out and the QA fixtures cut from it),
 * with the production functions that serve them. No database, no network, nothing typed by hand.
 *
 *   npx tsx e2e-shots/home-data.ts          writes app/lib/home/home-data.json
 *
 * `app/lib/home/homeData.test.ts` runs `buildHomeData` again and fails when the committed file differs, so the page cannot drift from the
 * demo accounts it describes. Every figure is stored as text: the page prints strings and computes none.
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { costByDay } from '../../backend/src/services/costByDay'
import { dayAxis } from '../../backend/src/services/dayAxis'
import { costByDayView } from '../app/dashboard/costByDayView'
import { describeStrip } from '../app/dashboard/costStrip'
import { describeHeadline, gradeView, totalBpsLabel } from '../app/dashboard/headline'
import { money } from '../app/lib/format'
import { demoBody } from '../app/lib/demo/store'
import { ruleBased } from '../app/ui/v8/home/gradeTiles'
import { DEMO_PROFILES } from '../app/utils/demoProfiles'

const at = (...p: string[]) => resolve(__dirname, ...p)
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const built = (id: string, file: string) => json(at('../../ml-service/demo_v2/out', id, file))
const MODERATE = 'demo-moderate'

export function buildHomeData() {
  const fx = json(at('fixtures', `${MODERATE}.json`))
  const days = costByDay(built(MODERATE, 'orders.json') as never, built(MODERATE, 'order_measurements.json') as never, null)
  const view = costByDayView({ available: true, window: null, days, axis: dayAxis(days.map((d) => d.totalUsd)) })
  if (view.kind !== 'rows') throw new Error('the daily costs of the demo did not build')
  const strip = describeStrip(fx.ordersBody, true)
  const headline = describeHeadline(fx.ordersBody, true)
  if (!strip || !headline) throw new Error('the cost parts of the demo did not build')
  const flagged = (fx.explain.exceptions.items as Array<{ orderId: string; symbol: string; finding: string; usd: number }>)
  const ask = json(at('../app/lib/ask/ask-recorded-claims-1.1.0.json')) as { runs: Array<{ question: string; result: { answer: string; values: Array<{ placeholder: string; shown: string }> } }> }

  // the record of one fill, as the manifest states it: the text the hash panel hashes
  const f = json(at('../public/trade/manifest.json')).figures
  const record = { symbol: 'BTCUSDT', side: f.sideLabel as string, qty: f.text.qty as string, price: f.text.avgPrice as string, mid: f.text.mid as string, time: `2024-01-03 ${f.text.fillTime} UTC`, effectiveBps: f.text.effective.bps as string }

  return {
    source: 'Cut from the committed offline demo build by e2e-shots/home-data.ts. Synthetic traders, real Binance prices of January 2024.',
    account: MODERATE,
    total: { usd: money(headline.totalUsd) as string, bps: totalBpsLabel(headline) as string, orders: headline.orders.toLocaleString('en-US') },
    days: view.rows.map((r) => ({
      day: r.day, label: r.label, orders: r.orders, usd: r.total, text: r.totalText, fees: r.fees, unfilled: r.unfilled, execution: r.execution,
      feesText: r.feesText, unfilledText: r.unfilledText, executionText: r.executionText,
    })),
    parts: strip.parts.map((p) => ({ key: p.key, label: p.label, amount: p.amount, width: p.width, drawn: p.drawn })),
    flagged: { checked: fx.explain.exceptions.checked as number, items: flagged.slice(0, 4).map((i) => ({ orderId: i.orderId, symbol: i.symbol, finding: i.finding, usd: money(i.usd) as string })) },
    ask: ask.runs.map((r) => ({ question: r.question, answer: r.result.answer, values: r.result.values.map((v) => v.shown) })),
    traders: DEMO_PROFILES.map((d) => {
      const t = json(at('fixtures', `${d.id}.json`))
      const g = gradeView(200, t.v2Body)
      const h = describeHeadline(t.ordersBody, true)
      if (!g || g.kind !== 'graded' || !h) throw new Error(`${d.id} did not build`)
      const [low, high] = t.v2Body.result.band as [number, number]
      const v1 = ruleBased(demoBody(`/audit/score?userId=${d.id}`))   // the published v1 audit, as the API serves it
      if (!v1) throw new Error(`${d.id} has no stored v1 grade`)
      return {
        v1: { letter: v1.letter, value: v1.score, text: v1.score.toFixed(1), earlier: v1.earlier },
        id: d.id, name: d.archetype, tagline: d.tagline, letter: g.letter, version: g.scoringVersion,
        score: { value: g.score, text: g.score.toFixed(1) }, low: { value: low, text: low.toFixed(1) }, high: { value: high, text: high.toFixed(1) },
        usd: money(h.totalUsd) as string, bps: totalBpsLabel(h) as string,
        // every order placed, as /demo states it; h.orders is the smaller number of orders the total could measure
        orders: (t.ordersBody.counts.orders as number).toLocaleString('en-US'),
      }
    }),
    record: { ...record, sha256: createHash('sha256').update(JSON.stringify(record)).digest('hex') },
  }
}

if (process.argv[1]?.endsWith('home-data.ts')) {
  writeFileSync(at('../app/lib/home/home-data.json'), `${JSON.stringify(buildHomeData(), null, 1)}\n`)
  console.log('wrote app/lib/home/home-data.json')
}
