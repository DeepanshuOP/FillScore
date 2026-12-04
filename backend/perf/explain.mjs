/**
 * explain("executionStats") for the queries behind the hot read routes (orders of 2026-12-03, B3). Local mongod only (the URI must be one local host).
 *   MONGODB_URI=mongodb://127.0.0.1:27019/fillscore_perf node perf/explain.mjs [label]
 * Prints, per query: the plan's stage chain, the index used, keys examined, documents examined, documents returned, server time, and whether an
 * in-memory SORT stage was needed. The same queries are those of routes/audit.ts (projections shortened to the field lists the routes use).
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { MongoClient } = createRequire(resolve(here, '../package.json'))('mongodb');
const uri = process.env.MONGODB_URI ?? '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[^,?@]*$/.test(uri)) { console.error('The explain script runs on a local MongoDB only.'); process.exit(1); }
const label = process.argv[2] ?? 'explain';
const A = '000000000000000000000fa1';
const from = new Date('2024-06-01T00:00:00Z'), to = new Date('2024-07-01T00:00:00Z');
const ORDER_P = { exchange: 1, symbol: 1, orderId: 1, type: 1, side: 1, status: 1, createdAt: 1, origQty: 1, executedQty: 1 };
const FILL_P = { exchange: 1, tradeId: 1, symbol: 1, orderId: 1, side: 1, orderType: 1, quantity: 1, executionPrice: 1, notional: 1, feeUsd: 1, isMaker: 1, executedAt: 1 };
const MEAS_P = { exchange: 1, symbol: 1, orderId: 1, 'shortfall.totalBps': 1, 'shortfall.intendedNotional': 1, unmeasuredReason: 1 };

const QUERIES = [
  { name: 'orders: whole account (orders-summary, ledger, cost-by-day)', coll: 'orders', filter: { accountId: A }, proj: ORDER_P },
  { name: 'orders: placed in a month', coll: 'orders', filter: { accountId: A, createdAt: { $gte: from, $lt: to } }, proj: ORDER_P },
  { name: 'trades: whole account (summary routes read all fills)', coll: 'trades', filter: { accountId: A }, proj: FILL_P },
  { name: 'trades: fills page 1 (sort executedAt desc, limit 50)', coll: 'trades', filter: { accountId: A }, sort: { executedAt: -1 }, skip: 0, limit: 50 },
  { name: 'trades: fills page 50 (skip 2450)', coll: 'trades', filter: { accountId: A }, sort: { executedAt: -1 }, skip: 2450, limit: 50 },
  { name: 'trades: fills of a month, page 1', coll: 'trades', filter: { accountId: A, executedAt: { $gte: from, $lt: to } }, sort: { executedAt: -1 }, skip: 0, limit: 50 },
  { name: 'trades: coverage count (measured values of the fills)', coll: 'trades', filter: { accountId: A, 'measurement.fillVsPublic.bps': { $gt: -Infinity, $lt: Infinity } }, count: true },
  { name: 'order_measurements: whole account', coll: 'order_measurements', filter: { accountId: A }, proj: MEAS_P },
  { name: 'order_measurements: of 500 orders by id', coll: 'order_measurements', filter: { accountId: A, orderId: { $in: Array.from({ length: 500 }, (_, i) => `perf-${i * 7}`) } }, proj: MEAS_P },
  { name: 'trades: of 500 orders by id', coll: 'trades', filter: { accountId: A, orderId: { $in: Array.from({ length: 500 }, (_, i) => `perf-${i * 7}`) } }, proj: FILL_P },
  { name: 'scores_v2: latest', coll: 'scores_v2', filter: { accountId: A }, sort: { computedAt: -1 }, limit: 1 },
];

const chain = (p) => (p ? [p.stage + (p.indexName ? `(${p.indexName})` : ''), ...chain(p.inputStage), ...(p.inputStages ?? []).flatMap(chain)] : []);
const client = await MongoClient.connect(uri);
const db = client.db();
const out = [];
for (const q of QUERIES) {
  const c = db.collection(q.coll);
  let ex;
  if (q.count) ex = await c.aggregate([{ $match: q.filter }, { $count: 'n' }]).explain('executionStats');
  else {
    let cur = c.find(q.filter, q.proj ? { projection: q.proj } : {});
    if (q.sort) cur = cur.sort(q.sort);
    if (q.skip) cur = cur.skip(q.skip);
    if (q.limit) cur = cur.limit(q.limit);
    ex = await cur.explain('executionStats');
  }
  const es = ex.executionStats ?? ex.stages?.[0]?.$cursor?.executionStats;
  const win = ex.queryPlanner?.winningPlan ?? ex.stages?.[0]?.$cursor?.queryPlanner?.winningPlan;
  const stages = chain(win);
  const row = { query: q.name, plan: stages.join(' > '), keysExamined: es.totalKeysExamined, docsExamined: es.totalDocsExamined, returned: es.nReturned, ms: es.executionTimeMillis, memorySort: stages.some((s) => s.startsWith('SORT')) };
  out.push(row);
  console.log(`${row.query}\n    plan: ${row.plan}\n    keys ${row.keysExamined}, docs ${row.docsExamined}, returned ${row.returned}, ${row.ms} ms, in-memory sort: ${row.memorySort}`);
}
const dir = resolve(here, '../../.work/perf'); mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, `${label}.json`), JSON.stringify(out, null, 2));
const idx = {};
for (const n of ['orders', 'trades', 'order_measurements']) idx[n] = (await db.collection(n).indexes()).map((i) => i.name);
console.log('indexes:', JSON.stringify(idx));
await client.close();
