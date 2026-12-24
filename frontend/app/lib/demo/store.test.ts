// The stored demo answers as the site serves them. That they equal the API's own is checked where the API code is
// (backend/src/demoAnswers); here: what is served from the store, what is left to the API, and that no request is made for a stored one.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoRewrites } from '../../../demoRewrites.mjs'
import { GET, PATCH } from '../../demo-answers/[...path]/route'
import { GET as review } from '../../demo-answers/review/[id]/route'
import { demoAnswer, demoBody, siteFetch } from './store'

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
const noNetwork = () => { const f = vi.fn(async () => new Response('{"from":"api"}', { status: 200, headers: { 'content-type': 'application/json' } })); vi.stubGlobal('fetch', f); return f }
const call = (path: string, search: string, init?: RequestInit) => ({ request: new Request(`http://site.test/demo-answers/${path}${search}`, init), ctx: { params: Promise.resolve({ path: path.split('/') }) } })

describe('the stored demo answers', () => {
  it('hold the locked v1 grades and the synthetic label for the three accounts', () => {
    // CLAUDE.md rule 5
    for (const [id, score, grade] of [['demo-disciplined', 95.88542572161496, 'A'], ['demo-moderate', 84.80888516669383, 'B'], ['demo-aggressive', 60.67469266790485, 'C']] as const) {
      expect(demoBody(`/audit/score?userId=${id}`)).toMatchObject({ avgFillScore: score, fillGrade: grade, dataSource: 'synthetic-demo' })
    }
  })
  it('answer for no other account', () => {
    for (const id of ['demo-bybit', 'someone', '__proto__', '']) expect(demoAnswer(`/audit/score?userId=${id}`)).toBeNull()
    expect(demoAnswer('/audit/score')).toBeNull()
    expect(demoAnswer('/audit/share/someone')).toBeNull()
  })
  it('are off under the e2e flag, whose tests reshape the demo data', async () => {
    vi.stubEnv('FILLSCORE_E2E', '1')
    const f = noNetwork()
    expect(demoBody('/audit/score?userId=demo-moderate')).toBeNull()
    await siteFetch('http://localhost:3001/api/audit/score?userId=demo-moderate')
    const { request, ctx } = call('audit/score', '?userId=demo-moderate')
    expect(await (await GET(request, ctx)).json()).toEqual({ from: 'api' })
    expect(f).toHaveBeenCalledTimes(2)
    expect((await review(new Request('http://x'), { params: Promise.resolve({ id: 'demo-moderate' }) })).status).toBe(404)
    expect(demoRewrites({ FILLSCORE_E2E: '1' })).toEqual([])
  })
})

describe('the site route for demo reads', () => {
  it('serves a stored answer, a file and a review without a request', async () => {
    const f = noNetwork()
    const a = call('audit/orders-summary', '?userId=demo-moderate&from=2024-01-05&to=2024-01-20')
    const r = await GET(a.request, a.ctx)
    expect(r.headers.get('cache-control')).toContain('s-maxage')
    expect(await r.json()).toMatchObject({ available: true, window: { days: 15 } })   // Jan 5 to Jan 20, the end not included
    const pdf = call('audit/report', '?userId=demo-moderate')
    const file = await GET(pdf.request, pdf.ctx)
    expect(file.headers.get('content-type')).toBe('application/pdf')
    expect(file.headers.get('content-disposition')).toBe('attachment; filename="fillscore-audit-demo-moderate.pdf"')
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-')
    const events = await (await review(new Request('http://x'), { params: Promise.resolve({ id: 'demo-moderate' }) })).json()
    expect(events.at(-1).event).toBe('complete')
    expect(f).not.toHaveBeenCalled()
  })
  it('asks the API for an address it does not store, and for every change', async () => {
    const f = noNetwork()
    const other = call('audit/coach', '?userId=demo-moderate')
    expect(await (await GET(other.request, other.ctx)).json()).toEqual({ from: 'api' })
    const note = call('audit/trades/t1/note', '?userId=demo-moderate', { method: 'PATCH', body: '{"note":"x"}' })
    await PATCH(note.request, note.ctx)
    const calls = f.mock.calls as unknown as Array<[string, RequestInit]>
    expect(calls[0][0]).toMatch(/\/api\/audit\/coach\?userId=demo-moderate$/)
    expect(calls[1][1]).toMatchObject({ method: 'PATCH', body: '{"note":"x"}' })
  })
  it('says the API could not be reached when it sleeps', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    const other = call('audit/coach', '?userId=demo-moderate')
    expect((await GET(other.request, other.ctx)).status).toBe(502)
  })
})

describe('the rewrites', () => {
  it('send only signed-out demo reads and cookieless session questions to the site itself', () => {
    const rules = demoRewrites({})
    const audit = rules.find((r) => r.source === '/api/audit/:path*')! as { has: Array<{ value: string }>; missing: unknown }
    const m = new RegExp(`^${audit.has[0].value}$`)
    expect(['demo-disciplined', 'demo-moderate', 'demo-aggressive'].every((v) => m.test(v))).toBe(true)
    expect(['demo-moderate2', 'xdemo-moderate', 'demo-bybit', 'user1'].some((v) => m.test(v))).toBe(false)
    expect(audit.missing).toEqual([{ type: 'header', key: 'authorization' }])
    expect(rules.find((r) => r.source === '/api/auth/refresh')).toMatchObject({ missing: [{ type: 'cookie', key: 'refreshToken' }] })
  })
})
