/**
 * Seed the performance lab's synthetic account into a LOCAL mongod (orders of 2026-12-03, B1).
 *   MONGODB_URI=mongodb://127.0.0.1:27019/fillscore_perf npx ts-node perf/seedPerf.ts [--orders 40000] [--fills 100000]
 * Refuses any URI that is not one local host (assertLocalUri) before it connects. Removes the lab account's earlier documents first, writes
 * only that account (id PERF_ACCOUNT_ID), every document `dataSource: 'synthetic-demo'`. It does not import config/env, so no .env file is read.
 */
import mongoose from 'mongoose';
import { assertLocalUri, generatePerfData, PERF_ACCOUNT_ID } from '../src/perf/perfData';
import { Order } from '../src/models/Order';
import { Trade } from '../src/models/Trade';
import { OrderMeasurement } from '../src/models/OrderMeasurement';
import { ScoreV2 } from '../src/models/ScoreV2';

const arg = (name: string, dflt: number) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : dflt; };

async function insertInBatches(model: mongoose.Model<any>, docs: object[], size = 5000) {
    for (let i = 0; i < docs.length; i += size) await model.collection.insertMany(docs.slice(i, i + size) as never[], { ordered: false });
}

async function main() {
    const uri = assertLocalUri(process.env.MONGODB_URI);
    const orders = arg('orders', 40000), fills = arg('fills', 100000);
    const t0 = Date.now();
    const data = generatePerfData({ orders, fills });
    console.log(`generated ${data.orders.length} orders, ${data.fills.length} fills, ${data.measurements.length} measurements in ${Date.now() - t0} ms`);
    await mongoose.connect(uri);
    try {
        for (const m of [Order, Trade, OrderMeasurement]) await m.init();   // the indexes the models define now, built before the insert
        await Promise.all([Order.deleteMany({ accountId: PERF_ACCOUNT_ID }), Trade.deleteMany({ accountId: PERF_ACCOUNT_ID }), OrderMeasurement.deleteMany({ accountId: PERF_ACCOUNT_ID })]);
        const t1 = Date.now();
        await insertInBatches(Order, data.orders);
        await insertInBatches(Trade, data.fills.map((f) => ({ ...f, createdAt: f.executedAt, updatedAt: f.executedAt, note: '' })));
        await insertInBatches(OrderMeasurement, data.measurements);
        // one stored measured score for the lab account, so `GET /audit/v2` reads a document (a synthetic value, local database only)
        await ScoreV2.deleteMany({ accountId: PERF_ACCOUNT_ID });
        await ScoreV2.collection.insertOne({ accountId: PERF_ACCOUNT_ID, scoringVersion: 'v2.3.0', versionFileSha256: 'perf-lab', measureVersion: '1.0.0', integrityHash: 'perf-lab',
            inputKeys: [], computedAt: new Date('2025-01-01T00:00:00Z'), result: { components: {}, composite: 90, grade: 'A', band: [88, 92], reason: null, orders, fills } });
        console.log(`inserted in ${Date.now() - t1} ms into ${mongoose.connection.name}`);
        console.log(JSON.stringify({ account: PERF_ACCOUNT_ID, orders: await Order.countDocuments({ accountId: PERF_ACCOUNT_ID }),
            fills: await Trade.countDocuments({ accountId: PERF_ACCOUNT_ID }), measurements: await OrderMeasurement.countDocuments({ accountId: PERF_ACCOUNT_ID }) }));
    } finally {
        await mongoose.disconnect();
    }
}

main().catch((e) => { console.error(String((e as Error).message)); process.exit(1); });
