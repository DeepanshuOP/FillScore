/**
 * The stored demo answers (the site serves them while the API sleeps) against the API code itself.
 *
 * The real API runs over the committed demo files in an in-memory database (demoApi.ts). This test asks it every address the demo pages use,
 * asks the site's own resolver (frontend/app/lib/demo/resolve.ts) the same address over the stored files, and fails on any difference.
 *
 * When an API answer changes on purpose, write the files again and commit them with the change:
 *   cd backend && WRITE_DEMO_ANSWERS=1 npx vitest run src/demoAnswers
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { isDeepStrictEqual } from 'util';
import zlib from 'zlib';
import { answerKey, resolveDemo, type PeriodAnswers, type WholeAnswers } from '../../../../frontend/app/lib/demo/resolve';
import { DEMOS, januaryWindows, mapSome, startDemoApi, type Answer, type DemoApi, type DemoId } from './demoApi';

const DIR = path.resolve(__dirname, '../../../../frontend/app/lib/demo/answers');
const WRITE = process.env.WRITE_DEMO_ANSWERS === '1';
const MINUTES = 60_000;

/** Addresses stored word for word (the account is added to each). */
const PLAIN = ['/audit/score', '/audit/v2', '/audit/orders-summary', '/audit/cost-by-day', '/audit/order-months', '/audit/coverage', '/audit/rankings?by=symbol',
    '/audit/rankings?by=hour', '/audit/venue-comparison'];
const RULES = ['', 'rule=above-expected-interval', 'rule=high-total-cost', 'rule=unfilled-cost'];
const QUEUE = ['', 'includeDismissed=1'].flatMap((d) => RULES.flatMap((r) => ['', 'offset=20', 'offset=40'].map((o) => [d, o, r].filter(Boolean).join('&')))).map((q) => `/audit/exceptions${q ? `?${q}` : ''}`);
const FILES = ['/audit/report', '/audit/trades/export', '/audit/trades/export?exchange=binance'];

const withUser = (address: string, demo: DemoId) => `${address}${address.includes('?') ? '&' : '?'}userId=${demo}`;
const keyOf = (address: string) => { const u = new URL(address, 'http://x'); return answerKey(u.pathname, u.searchParams); };

/** A PDF carries the moment it was made (its creation date, and an id made from it); nothing else in it may differ. */
const withoutDate = (b: Buffer) => b.toString('latin1').replace(/\(D:\d{14}Z\)/g, '(D:)').replace(/\/ID \[[^\]]*\]/g, '/ID []');
const comparable = (type: string, b: Buffer) => (type.includes('pdf') ? withoutDate(b) : b.toString('utf8'));

async function buildWhole(api: DemoApi, demo: DemoId): Promise<WholeAnswers> {
    const answers: Record<string, unknown> = {};
    for (const a of [...PLAIN, ...QUEUE]) answers[keyOf(a)] = await api.json(withUser(a, demo));
    answers[`/audit/share/${demo}`] = await api.json(`/audit/share/${demo}`);
    const ledger = await api.json(withUser('/audit/orders-ledger', demo));
    const costOrder = (await api.json(withUser('/audit/orders-ledger?sort=cost', demo))).orders.map((r: any) => r.key);
    const replays = Object.fromEntries(await mapSome(ledger.orders as any[], async (o) => [o.orderId, await api.json(withUser(`/audit/orders/${o.orderId}/replay?symbol=${o.symbol}`, demo))]));
    const files: WholeAnswers['files'] = {};
    for (const f of FILES) {
        const a = await api.get(withUser(f, demo));
        expect(a.status, f).toBe(200);
        files[keyOf(f)] = { type: a.type, name: f.includes('report') ? `fillscore-audit-${demo}.pdf` : `fillscore-trades-${demo}.csv`, base64: a.bytes.toString('base64') };
    }
    return { answers, trades: await api.json(withUser('/audit/trades?limit=10000', demo)), ledger, costOrder, replays, files };
}

async function buildPeriods(api: DemoApi, demo: DemoId): Promise<PeriodAnswers> {
    const out: PeriodAnswers = { summary: {}, days: {}, fills: {} };
    const read = (a: string) => api.json(withUser(a, demo));
    const got = await mapSome(januaryWindows(), async (w) => {
        const q = `from=${w.from}&to=${w.to}`;
        const [summary, days, fills] = [await read(`/audit/orders-summary?${q}&compare=previous`), await read(`/audit/cost-by-day?${q}&compare=previous`), await read(`/audit/trades?${q}&limit=1`)];
        return { key: `${w.from}/${w.to}`, summary, days, fills: { window: fills.window, windowFigures: fills.windowFigures } };
    });
    for (const g of got) { out.summary[g.key] = g.summary; out.days[g.key] = g.days; out.fills[g.key] = g.fills; }
    return out;
}

/**
 * Equal, with a sum allowed to differ in its last digits (1e-12 of its size). Only for the ledger of a period: the API adds up an order's
 * fills in the order the database hands them over, which is not the same for a period as for the whole history (0.1 + 0.2 + 0.3 is
 * 0.6000000000000001 and 0.3 + 0.2 + 0.1 is 0.6). No shown figure has that many digits.
 */
function equalSums(a: unknown, b: unknown): boolean {
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
    const [ka, kb] = [Object.keys(a), Object.keys(b)];
    return Array.isArray(a) === Array.isArray(b) && ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && equalSums((a as any)[k], (b as any)[k]));
}

const fileOf = (demo: DemoId, part: 'whole' | 'periods') => path.join(DIR, `${demo}.${part}.json.br`);
const readStored = (demo: DemoId, part: 'whole' | 'periods') => JSON.parse(zlib.brotliDecompressSync(fs.readFileSync(fileOf(demo, part))).toString('utf8'));
function writeStored(demo: DemoId, part: 'whole' | 'periods', doc: unknown) {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(fileOf(demo, part), zlib.brotliCompressSync(Buffer.from(JSON.stringify(doc)), { params: { [zlib.constants.BROTLI_PARAM_LGWIN]: 24 } }));
}

describe('the stored demo answers equal what the API code returns', () => {
    let api: DemoApi;
    beforeAll(async () => { api = await startDemoApi(); }, 2 * MINUTES);
    afterAll(async () => { await api?.close(); });

    describe.each(DEMOS)('%s', (demo) => {
        let whole: WholeAnswers, periods: PeriodAnswers;

        /** The site's answer and the API's, for one address. */
        const both = async (address: string) => {
            const full = withUser(address, demo), u = new URL(full, 'http://x');
            const [mine, theirs]: [ReturnType<typeof resolveDemo>, Answer] = [resolveDemo(whole, () => periods, u.pathname, u.searchParams), await api.get(full)];
            return { mine: mine?.kind === 'json' ? mine.body : mine, theirs: JSON.parse(theirs.bytes.toString('utf8')), status: theirs.status };
        };
        const same = async (addresses: string[], equal: (a: unknown, b: unknown) => boolean = isDeepStrictEqual) => {
            const wrong = (await mapSome(addresses, async (a) => {
                const { mine, theirs, status } = await both(a);
                if (status !== 200) return `${a}: HTTP ${status}`;
                if (equal(mine, theirs)) return null;
                const fields = [...new Set([...Object.keys(mine ?? {}), ...Object.keys(theirs)])].filter((k) => !equal((mine as any)?.[k], theirs[k]));
                return `${a}: ${fields.map((k) => `${k} is ${JSON.stringify((mine as any)?.[k])?.slice(0, 160)}, the API says ${JSON.stringify(theirs[k])?.slice(0, 160)}`).join('; ')}`;
            })).filter(Boolean);
            expect(wrong.slice(0, 3), `${wrong.length} of ${addresses.length} stored answers differ; see this file's header`).toEqual([]);
        };

        it('was stored as the API answers now: whole history, receipts and files', async () => {
            const built = await buildWhole(api, demo);
            if (WRITE) writeStored(demo, 'whole', built);
            whole = readStored(demo, 'whole');
            const { files: storedFiles, ...stored } = whole, { files: builtFiles, ...now } = built;
            expect(stored).toEqual(JSON.parse(JSON.stringify(now)));
            expect(Object.keys(storedFiles)).toEqual(Object.keys(builtFiles));
            for (const [k, f] of Object.entries(builtFiles)) {
                expect(storedFiles[k].type, k).toBe(f.type);
                expect(comparable(f.type, Buffer.from(storedFiles[k].base64, 'base64')) === comparable(f.type, Buffer.from(f.base64, 'base64')), `${k} differs`).toBe(true);
            }
        }, 3 * MINUTES);

        it('was stored as the API answers now: every period of January 2024', async () => {
            const built = await buildPeriods(api, demo);
            if (WRITE) writeStored(demo, 'periods', built);
            periods = readStored(demo, 'periods');
            expect(Object.keys(periods.summary)).toHaveLength(496);   // 31 x 32 / 2 periods of whole days in a month of 31
            expect(periods).toEqual(JSON.parse(JSON.stringify(built)));
        }, 5 * MINUTES);

        it('resolves every address of the pages to the API answer', async () => {
            await same([...PLAIN, ...QUEUE, '/audit/orders-ledger', '/audit/orders-ledger?sort=cost', '/audit/orders-ledger?sort=cost&limit=5', '/audit/orders-ledger?limit=50']);
        }, MINUTES);

        it('cuts the fills by symbol, side, grade and page as the API does', async () => {
            const symbols = ['ALL', ...new Set(whole.trades.trades.map((t) => t.symbol)), 'XRPUSDT'];
            const pages = Math.ceil(whole.trades.trades.length / 50) + 1;
            await same([
                '/audit/trades',
                ...Array.from({ length: pages }, (_, i) => `/audit/trades?page=${i + 1}&limit=50&symbol=ALL&side=ALL&grade=ALL`),
                ...symbols.flatMap((s) => ['ALL', 'BUY', 'SELL'].flatMap((side) => [1, 2].map((p) => `/audit/trades?page=${p}&limit=50&symbol=${s}&side=${side}&grade=ALL`))),
                '/audit/trades?page=1&limit=50&grade=A',
                ...januaryWindows().filter((_, i) => i % 5 === 0).flatMap((w) => [`/audit/trades?page=1&limit=50&symbol=ALL&from=${w.from}&to=${w.to}`,
                    `/audit/trades?page=1&limit=50&symbol=BTCUSDT&side=BUY&from=${w.from}&to=${w.to}`]),
            ]);
        }, 3 * MINUTES);

        it('cuts the ledger and the period views as the API does, for every period', async () => {
            await same(januaryWindows().flatMap((w, i) => {
                const q = `from=${w.from}&to=${w.to}`;
                return [`/audit/orders-ledger?${q}`, ...(i % 5 === 0 ? [`/audit/orders-ledger?sort=cost&limit=5&${q}`] : [])];
            }), equalSums);
            await same(januaryWindows().filter((_, i) => i % 5 === 0).flatMap((w) => ['orders-summary', 'cost-by-day'].map((v) => `/audit/${v}?from=${w.from}&to=${w.to}`)));
        }, 5 * MINUTES);

        it('leaves an address it does not store to the API', () => {
            const ask = (a: string) => { const u = new URL(withUser(a, demo), 'http://x'); return resolveDemo(whole, () => periods, u.pathname, u.searchParams); };
            for (const a of ['/audit/coach', '/audit/trades?limit=0', '/audit/trades?cursor=abc', '/audit/trades?from=2024-01-05', '/audit/orders-summary?from=2023-12-30&to=2024-01-05',
                '/audit/orders-ledger?compare=previous&from=2024-01-01&to=2024-01-05', '/audit/orders/none/replay', '/audit/exceptions?limit=7']) expect(ask(a), a).toBeNull();
        });
    });

    it('carries the locked v1 grades and the synthetic label', () => {
        // the locked grades of gradeInvariance.test.ts
        const locked = { 'demo-disciplined': [95.88542572161496, 'A'], 'demo-moderate': [84.80888516669383, 'B'], 'demo-aggressive': [60.67469266790485, 'C'] } as const;
        for (const demo of DEMOS) {
            const score = readStored(demo, 'whole').answers['/audit/score'];
            expect([score.avgFillScore, score.fillGrade]).toEqual(locked[demo]);
            expect(score.dataSource).toBe('synthetic-demo');
        }
    });
});
