/**
 * The real API over the committed demo files, in the test's own in-memory MongoDB. It is the one source of the answers the site stores for
 * the demo accounts (frontend/app/lib/demo/answers/): demoAnswers.test.ts writes them from here and fails when they stop matching.
 *
 * Inputs: ml-service/demo_v2/out (the files the demo was seeded from) and frozenAudits.json (the three published v1 audits, which exist
 * only in the live database). Nothing here can reach another database: test-setup.ts starts the in-memory server and sets its address.
 */
import http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import mongoose, { Types } from 'mongoose';
import { planDemoSeed, readDemoFiles } from '../../scripts/seedDemoV2';
import frozen from './frozenAudits.json';

export const DEMOS = ['demo-disciplined', 'demo-moderate', 'demo-aggressive'] as const;
export type DemoId = (typeof DEMOS)[number];
/** The site's address, printed in the PDF. A public host name, not a secret. */
const SITE_URL = 'https://fill-score-kappa.vercel.app';

const SEEDED = new Date('2026-11-13T19:13:49.928Z');

export interface Answer { status: number; type: string; bytes: Buffer }
export interface DemoApi { get(path: string): Promise<Answer>; json(path: string): Promise<any>; close(): Promise<void> }

/** Ids that rise in the order of the files, as an insert gives them: fills of the same millisecond are listed by id. */
const idOf = (n: number) => new Types.ObjectId(n.toString(16).padStart(24, '0'));

export async function startDemoApi(): Promise<DemoApi> {
    // read when the app's modules load, so they are set before the imports below: this one address sends every request
    process.env.AUDIT_READ_LIMIT_MAX = '999999';
    process.env.GLOBAL_LIMIT_MAX = '999999';
    process.env.FRONTEND_URL = SITE_URL;
    const uri = process.env.MONGODB_URI ?? '';
    if (!/^mongodb:\/\/127\.0\.0\.1[:/]/.test(uri)) throw new Error('the demo answers are built only on the in-memory database');
    await mongoose.connect(uri);
    const [{ createApp }, { Trade }, { Order }, { OrderMeasurement }, { Audit }] = await Promise.all([
        import('../../app'), import('../../models/Trade'), import('../../models/Order'), import('../../models/OrderMeasurement'), import('../../models/Audit'),
    ]);
    const plan = planDemoSeed(readDemoFiles(path.resolve(__dirname, '../../../../ml-service/demo_v2/out')));
    let n = 0;
    for (const demo of DEMOS) {
        const p = plan[demo];
        // (a fill is served with its row's own dates: the day the demo was seeded, so two runs give the same answer)
        await Trade.insertMany(p.trades.map((d) => ({ ...d, _id: idOf(++n), createdAt: SEEDED, updatedAt: SEEDED })), { timestamps: false });
        await Order.insertMany(p.orders.map((d) => ({ ...d, _id: idOf(++n) })));
        // The live rows were seeded on 2026-11-13, a day before the expected cost per order existed, so the live API answers with none.
        // It is left out here too: a stored answer must equal the live one. Take this line's filter away when the demo is seeded again.
        await OrderMeasurement.insertMany(p.orderMeasurements.map(({ expectedCost: _notInTheLiveRows, ...d }) => ({ ...d, _id: idOf(++n) })));
        const a = frozen[demo];
        await Audit.collection.insertOne({ ...a, _id: new Types.ObjectId(a._id), createdAt: new Date(a.createdAt), updatedAt: new Date(a.updatedAt),
            period: { start: new Date(a.period.start), end: new Date(a.period.end) } } as any);
    }
    const server = http.createServer(createApp());
    // Writing the files compresses for seconds without a pause, longer than the 5 s after which a server drops an idle connection: the next
    // request then failed with ECONNRESET. 0 keeps them open until close().
    server.keepAliveTimeout = 0;
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    const get = async (p: string): Promise<Answer> => {
        const r = await fetch(`${base}${p}`);
        return { status: r.status, type: r.headers.get('content-type') ?? '', bytes: Buffer.from(await r.arrayBuffer()) };
    };
    return {
        get,
        json: async (p) => {
            const a = await get(p);
            if (a.status !== 200) throw new Error(`${p}: HTTP ${a.status}`);
            return JSON.parse(a.bytes.toString('utf8'));
        },
        close: async () => { await new Promise((r) => server.close(r)); },
    };
}

/** Runs `fn` over the items, a few at a time, and keeps their order. */
export async function mapSome<T, R>(items: T[], fn: (t: T) => Promise<R>, width = 8): Promise<R[]> {
    const out = new Array<R>(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: width }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }));
    return out;
}

/** Every period of whole days the picker can choose inside January 2024, the one month that holds demo orders: 31 x 32 / 2 = 496. */
export function januaryWindows(): Array<{ from: string; to: string }> {
    const day = (i: number) => new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
    const out: Array<{ from: string; to: string }> = [];
    for (let a = 0; a < 31; a++) for (let b = a + 1; b <= 31; b++) out.push({ from: day(a), to: day(b) });
    return out;
}
