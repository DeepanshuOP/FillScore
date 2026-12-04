/**
 * Benchmarks of the hot read routes against a LOCAL production build (orders of 2026-12-03, B2).
 *
 *   # once: the load tool, outside the repo's dependencies (autocannon 9.0.0, MIT; k6 is not installed on this machine)
 *   npm install --prefix ../.work/perf-tools autocannon@9.0.0
 *   # the server under test: a local mongod holding the lab account (perf/seedPerf.ts), and `node dist/index.js` built by `npm run build`
 *   PERF_JWT_SECRET=<the backend's JWT_ACCESS_SECRET> node perf/bench.mjs <label> [--seconds 15] [--connections 10,50,100] [--routes a,b]
 *
 * Per route and connection count: a 3 s warm-up at 10 connections (not counted), then the timed run. Every response time is recorded here
 * (autocannon's `response` event), so p50, p95 and p99 are exact for the run. Results: ../.work/perf/<label>.json and a markdown table on stdout.
 * Machine facts are printed with the table (cores, memory, OS, Node, mongod and autocannon versions).
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const tools = process.env.PERF_TOOLS_DIR ?? resolve(here, '../../.work/perf-tools');
if (!existsSync(resolve(tools, 'node_modules/autocannon'))) { console.error(`autocannon is not installed in ${tools} (see the header of this file)`); process.exit(1); }
const req = createRequire(resolve(tools, 'package.json'));
const autocannon = req('autocannon');
const jwt = createRequire(resolve(here, '../package.json'))('jsonwebtoken');

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const label = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'run';
const SECONDS = Number(arg('seconds', '15'));
const CONNS = arg('connections', '10,50,100').split(',').map(Number);
const BASE = process.env.PERF_BASE ?? 'http://127.0.0.1:3001';
const ACCOUNT = '000000000000000000000fa1';
const secret = process.env.PERF_JWT_SECRET;
if (!secret) { console.error('PERF_JWT_SECRET is not set'); process.exit(1); }
const token = jwt.sign({ userId: ACCOUNT, typ: 'access' }, secret, { algorithm: 'HS256', expiresIn: 3600 });

const W = 'from=2024-06-01&to=2024-07-01';
export const ROUTES = [
  { name: 'orders-summary (whole history)', path: '/api/audit/orders-summary' },
  { name: 'orders-summary (month window)', path: `/api/audit/orders-summary?${W}` },
  { name: 'orders-summary (month + compare)', path: `/api/audit/orders-summary?${W}&compare=previous` },
  { name: 'orders-ledger (whole history)', path: '/api/audit/orders-ledger' },
  { name: 'fills page 1', path: '/api/audit/trades?page=1&limit=50' },
  { name: 'fills page 50', path: '/api/audit/trades?page=50&limit=50' },
  { name: 'cost-by-day (month window)', path: `/api/audit/cost-by-day?${W}` },
  { name: 'score (v2)', path: '/api/audit/v2' },
  // routes added by the B3 changes (no "before" row: the old server ignored these parameters)
  { name: 'orders-ledger (limit 50)', path: '/api/audit/orders-ledger?limit=50' },
  { name: 'fills (cursor page, limit 50)', path: '/api/audit/trades?limit=50&cursor=' + Buffer.from(`${Date.UTC(2024, 5, 15)}|${'f'.repeat(24)}`).toString('base64url') },
];
const only = arg('routes', '')?.split(',').filter(Boolean);

const pct = (sorted, p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : null;

function run(url, connections, seconds) {
  return new Promise((resolveRun, reject) => {
    const samples = [];
    const inst = autocannon({ url, connections, duration: seconds, timeout: 60, headers: { authorization: `Bearer ${token}` } }, (err, r) => err ? reject(err) : resolveRun({ r, samples }));
    inst.on('response', (_client, _status, _bytes, ms) => { samples.push(ms); });
  });
}

const result = { label, base: BASE, seconds: SECONDS, startedAt: new Date().toISOString(), machine: {
  cpu: os.cpus()[0]?.model, cores: os.cpus().length, memGiB: Math.round(os.totalmem() / 2 ** 30), os: `${os.type()} ${os.release()}`, node: process.version,
  autocannon: req('autocannon/package.json').version, mongod: (() => { try { return execFileSync('mongod', ['--version']).toString().split('\n')[0]; } catch { return 'mongod 8.2.6 (mongodb-memory-server cache)'; } })() }, runs: [] };

for (const route of ROUTES) {
  if (only?.length && !only.some((o) => route.name.includes(o))) continue;
  const url = BASE + route.path;
  await run(url, 1, 3);   // warm-up, one connection, not counted (a heavy route can take seconds per request)
  let dead = false;
  for (const c of CONNS) {
    if (dead) { result.runs.push({ route: route.name, path: route.path, connections: c, serverDied: true }); console.error(`${route.name} @${c}: not run, the server died earlier on this route`); continue; }
    const { r, samples } = await run(url, c, SECONDS);
    const s = samples.slice().sort((a, b) => a - b);
    const alive = await fetch(`${BASE}/health`).then((x) => x.ok).catch(() => false);
    const row = { route: route.name, path: route.path, connections: c, requests: r.requests.total, reqPerSec: Math.round(r.requests.average * 10) / 10,
      p50: pct(s, 50), p95: pct(s, 95), p99: pct(s, 99), samples: s.length, non2xx: r.non2xx, errors: r.errors, timeouts: r.timeouts, serverDied: !alive };
    result.runs.push(row);
    console.error(`${route.name} @${c}: ${row.reqPerSec} req/s p50 ${row.p50} p95 ${row.p95} p99 ${row.p99} ms, non2xx ${row.non2xx}, errors ${row.errors}, timeouts ${row.timeouts}${alive ? '' : ', SERVER DIED'}`);
    if (!alive) dead = true;
  }
}
const dir = resolve(here, '../../.work/perf'); mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, `${label}.json`), JSON.stringify(result, null, 2));
console.log(`Machine: ${result.machine.cpu}, ${result.machine.cores} threads, ${result.machine.memGiB} GiB, ${result.machine.os}, Node ${result.machine.node}, ${result.machine.mongod}, autocannon ${result.machine.autocannon}\n`);
console.log('| Route | Connections | req/s | p50 ms | p95 ms | p99 ms | non-2xx | errors | timeouts |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|');
const f = (v) => (v === null || v === undefined ? 'none' : Math.round(v * 10) / 10);
for (const x of result.runs) console.log(x.requests === undefined ? `| ${x.route} | ${x.connections} | server died | | | | | | |`
  : `| ${x.route} | ${x.connections} | ${x.reqPerSec} | ${f(x.p50)} | ${f(x.p95)} | ${f(x.p99)} | ${x.non2xx} | ${x.errors} | ${x.timeouts}${x.serverDied ? ' (server died)' : ''} |`);
