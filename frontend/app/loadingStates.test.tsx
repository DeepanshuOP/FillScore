// @vitest-environment jsdom
/**
 * Orders of 2026-12-03, step 1: loading is not a measurement.
 *
 * While a page's data is on its way, the page must not print a finding about that data: "not computed", "insufficient data", a count of
 * zero ("0 fills", "Showing 0 to 0 of 0"), the idle or waiting words of a run that has not been read yet, or columns that the loaded data
 * will hide. Production showed all of these on Fills and on AI review.
 *
 * Method: `renderToStaticMarkup` runs no effect, so the markup it returns is exactly the first paint, before any fetch has answered.
 * Every page of the app is rendered that way, with a `request` that never resolves where the page takes one, and each markup is
 * searched for the forbidden words.
 */
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('userId=demo-moderate'),
  useRouter: () => ({ replace: () => undefined, push: () => undefined }),
  usePathname: () => '/app',
}))
vi.mock('./context/AuthContext', () => ({
  useAuth: () => ({ accessToken: null, isLoading: false, refreshAccessToken: async () => null, user: null }),
}))

import Trades from './trades/TradesLedger'
import AgentCouncil from './components/AgentCouncil'
import OrdersView from './dashboard/OrdersView'
import RulesView from './dashboard/RulesView'
import RankingsView from './dashboard/RankingsView'
import { CostliestOrders } from './dashboard/CostliestOrders'
import { DashboardSection } from './dashboard/DashboardContent'
import { VIEWS } from './components/shell/nav'

/** What a page may not say before its data has arrived. Each pattern is one of the findings the order names. */
const FORBIDDEN: Array<[string, RegExp]> = [
  ['not computed', /not computed/i],
  ['insufficient data', /insufficient data/i],
  ['not measured', /not measured/i],
  ['a measured ValueState', /data-state="measured"/],
  ['a zero count of fills, orders or trades', /\b0 (fills?|orders?|trades?)\b/i],
  ['an empty page range', /Showing 0 to 0 of 0/i],
  ['an idle run', /\bIdle\b|Waiting for the run/],
  ['an empty state of a finished load', /No (orders|fills|trades) (yet|match)|No order met a rule|No measured orders yet/i],
]

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const never = () => new Promise<{ status: number; body: unknown }>(() => undefined)
const expectNone = (html: string) => {
  const t = text(html)
  for (const [name, re] of FORBIDDEN) {
    // words are searched in the visible text (a class name such as "px-0 order-1" is not a count); the ValueState marker in the markup
    const hit = (re.source.startsWith('data-state') ? html : t).match(re)?.[0] ?? null
    expect(hit, `printed ${name} while loading`).toBeNull()
  }
}

describe('no page prints a finding before its data arrived', () => {
  it('Fills: no tiles with findings, no "0 fills" sentence, no page range, no data-dependent columns', () => {
    const html = renderToStaticMarkup(<Trades />)
    expectNone(html)
    expect(text(html)).not.toMatch(/\d+ fills? on /)
    // the columns the loaded data would hide are not in the header until the rows are in
    for (const hidden of ['Slippage', 'Score', 'Grade']) expect(html, `column ${hidden}`).not.toContain(`>${hidden}<`)
    // the columns every fills table has are there from the first paint, so the table does not change shape
    for (const col of ['Time (UTC)', 'Symbol', 'Side', 'Price', 'Size', 'Notional', 'Maker or taker']) expect(html).toContain(col)
    expect(html).toContain('data-testid="fills-tiles"')
    expect(html).toContain('aria-busy="true"')
  })

  it('AI review of a demo account says it is loading the recorded run, with skeleton cards', () => {
    const html = renderToStaticMarkup(<AgentCouncil userId="demo-moderate" />)
    expectNone(html)
    expect(text(html)).toContain('Loading the recorded run')
    expect(html).toContain('data-testid="council-skeleton"')
  })

  it('Orders, Flagged orders, Comparisons and Costliest orders show skeletons or "Loading"', () => {
    expectNone(renderToStaticMarkup(<OrdersView query="?userId=demo-moderate" mode="demo" auth={{ accessToken: null, refreshAccessToken: null }} request={never} openOrderId={null} />))
    expectNone(renderToStaticMarkup(<RulesView query="?userId=demo-moderate" readOnly request={never} />))
    expectNone(renderToStaticMarkup(<RankingsView query="?userId=demo-moderate" request={never} />))
    expectNone(renderToStaticMarkup(<CostliestOrders request={never} query="?userId=demo-moderate" onOpenOrder={() => undefined} />))
  })

  it.each(VIEWS)('the dashboard page "%s" with no figures yet shows its loading skeleton and nothing else', (id) => {
    const html = renderToStaticMarkup(<DashboardSection view={id} />)
    expectNone(html)
    expect(html, 'the page rendered its own skeleton, not the Suspense fallback').toContain('Loading the audit')
  })
})
