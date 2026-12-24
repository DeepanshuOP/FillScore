// fetchShareCard: the served card, validated; and its cache policy. In production the answer is cached for `revalidate` seconds (Next's data
// cache); the e2e run (FILLSCORE_E2E, set by playwright.config.ts) seeds new demo values every run, and Next keeps that cache across
// builds, so a cached answer of an earlier run was printed against this run's API (found 2026-12-03: every title read the previous run's
// score). Under FILLSCORE_E2E the fetch is not cached, as demoInitial.ts does.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchShareCard } from './served';

const body = { measured: null, locked: { grade: 'B', score: 84.80888516669383 }, counts: { orders: 3, fills: 5 }, makerRatio: 0.4, period: 'Jan 1 - Jan 31, 2024', exchange: 'BINANCE', dataSource: 'synthetic-demo' };
const ok = (b: unknown) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(b), { status: 200 }));

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('fetchShareCard', () => {
  it('returns the served card and caches for the given seconds in production', async () => {
    const f = ok(body); vi.stubGlobal('fetch', f); vi.stubEnv('FILLSCORE_E2E', '');
    expect(await fetchShareCard('someone', 60)).toEqual({ ...body });
    expect(f.mock.calls[0][1]).toEqual({ next: { revalidate: 60 } });
    expect(String(f.mock.calls[0][0])).toContain('/audit/share/someone');
  });
  it('reads a demo card from the stored answers, with no request to the API', async () => {
    const f = ok(body); vi.stubGlobal('fetch', f); vi.stubEnv('FILLSCORE_E2E', '');
    const card = await fetchShareCard('demo-moderate', 60);
    expect(f).not.toHaveBeenCalled();
    // the locked v1 grade of CLAUDE.md rule 5, and the fills of ml-service/demo_v2/out/demo-moderate/trades.json
    expect(card?.locked).toEqual({ grade: 'B', score: 84.80888516669383 });
    expect(card?.counts).toEqual({ orders: 245, fills: 607 });
    expect(card?.dataSource).toBe('synthetic-demo');
  });
  it('does not cache under the e2e flag', async () => {
    const f = ok(body); vi.stubGlobal('fetch', f); vi.stubEnv('FILLSCORE_E2E', '1');
    await fetchShareCard('demo-moderate', 60);
    expect(f.mock.calls[0][1]).toEqual({ cache: 'no-store' });
  });
  it('encodes the user id so a decoded "../" cannot reach another route', async () => {
    const f = ok(body); vi.stubGlobal('fetch', f);
    await fetchShareCard('../x', 60);
    expect(String(f.mock.calls[0][0])).toContain('/audit/share/..%2Fx');
  });
  it('treats an error status, a malformed body or a missing count as no card, never a card of made-up values', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    expect(await fetchShareCard('x', 60)).toBeNull();
    vi.stubGlobal('fetch', ok({ ...body, counts: { orders: 3 } }));
    expect(await fetchShareCard('x', 60)).toBeNull();
    vi.stubGlobal('fetch', ok({ ...body, dataSource: 'other' }));
    expect(await fetchShareCard('x', 60)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    expect(await fetchShareCard('x', 60)).toBeNull();
  });
  it('drops a grade block with a non-finite score instead of printing it', async () => {
    vi.stubGlobal('fetch', ok({ ...body, locked: { grade: 'B', score: null } }));
    expect((await fetchShareCard('x', 60))?.locked).toBeNull();
  });
});
