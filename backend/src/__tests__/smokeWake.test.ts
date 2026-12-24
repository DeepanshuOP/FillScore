import { describe, it, expect, afterEach } from 'vitest';
import http from 'http';
import path from 'path';
import { execFile } from 'child_process';
import { AddressInfo } from 'net';

/**
 * smoke_prod.sh wakes both Render services before it checks anything: it asks /health of each, at the same time and again and
 * again, until it answers 200 or the wait (2 minutes by default) is over. A service that is really down still fails.
 */
const script = path.resolve(__dirname, '../../../scripts/smoke_prod.sh');
const url = (s: http.Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;

interface Fake { server: http.Server; firstRequestAt: () => number | null }

/** A service that answers 503 (or, with `hang`, nothing at all) for `asleepMs` after its first request, then 200. */
function sleeper(asleepMs: number, hang = false): Promise<Fake> {
  let first: number | null = null;
  const server = http.createServer((_req, res) => {
    first ??= Date.now();
    const asleep = Date.now() - first < asleepMs;
    if (asleep && hang) return;   // this request is never answered, only a later one is
    res.statusCode = asleep ? 503 : 200;
    res.setHeader('content-type', 'application/json');
    res.end('{}');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, firstRequestAt: () => first })));
}

function run(args: string[], env: Record<string, string>): Promise<{ out: string; code: number }> {
  const base: NodeJS.ProcessEnv = { ...process.env };
  delete base.SMOKE_WAKE_TIMEOUT;
  return new Promise((resolve) => {
    execFile('bash', [script, ...args], { env: { ...base, SMOKE_TIMEOUT: '2', ...env } },
      (e, stdout) => resolve({ out: stdout, code: (e as { code?: number } | null)?.code ?? 0 }));
  });
}

describe('smoke_prod.sh: waking the services', () => {
  const open: http.Server[] = [];
  const start = async (ms: number, hang = false) => { const f = await sleeper(ms, hang); open.push(f.server); return f; };
  afterEach(() => { for (const s of open.splice(0)) { s.closeAllConnections(); s.close(); } });

  it('a service that answers 503 for 3 s and then wakes passes its checks', async () => {
    const [api, ml] = [await start(3000), await start(0)];
    const { out } = await run([url(api.server), url(ml.server), url(ml.server)], { SMOKE_WAKE_TIMEOUT: '20' });
    expect(out).toMatch(/PASS\s+backend \/health\s+HTTP 200/);
    expect(out).toMatch(/PASS\s+backend \/ready\s+HTTP 200/);
  }, 60000);

  it('a first request that is never answered does not use up the whole wait', async () => {
    // asleep 2 s, one attempt is cut off after 3 s, so the second attempt (at about 4 s of 20) is answered
    const [api, ml] = [await start(0), await start(2000, true)];
    const { out } = await run([url(api.server), url(ml.server), url(api.server)], { SMOKE_WAKE_TIMEOUT: '20', SMOKE_WAKE_ATTEMPT: '3' });
    expect(out).toMatch(/PASS\s+ml \/health\s+HTTP 200/);
    expect(out).toMatch(/ml awake after [3-9] s/);
  }, 60000);

  it('both are woken at the same time: the second does not wait for the first', async () => {
    const [api, ml] = [await start(3000, true), await start(3000, true)];
    await run([url(api.server), url(ml.server), url(ml.server)], { SMOKE_WAKE_TIMEOUT: '8', SMOKE_WAKE_ATTEMPT: '4' });
    expect(Math.abs(ml.firstRequestAt()! - api.firstRequestAt()!)).toBeLessThan(1500);
  }, 60000);

  it('a service that is down: the wait ends, its checks FAIL and the script exits 1', async () => {
    const [ml, gone] = [await start(0), await start(0)];
    const dead = url(gone.server);
    await new Promise((r) => gone.server.close(r));   // nothing listens on this port any more
    const { out, code } = await run([dead, url(ml.server), url(ml.server)], { SMOKE_WAKE_TIMEOUT: '3' });
    expect(out).toMatch(/backend not awake after 3 s/);
    expect(out).toMatch(/FAIL\s+backend \/health\s+HTTP 000/);
    expect(out).toMatch(/PASS\s+ml \/health\s+HTTP 200/);
    expect(code).toBe(1);
  }, 60000);

  it('a service that answers only errors never counts as awake', async () => {
    const [api, ml] = [await start(600_000), await start(0)];
    const { out, code } = await run([url(api.server), url(ml.server), url(ml.server)], { SMOKE_WAKE_TIMEOUT: '3' });
    expect(out).toMatch(/backend not awake after 3 s/);
    expect(out).toMatch(/FAIL\s+backend \/health\s+HTTP 503/);
    expect(code).toBe(1);
  }, 60000);

  it('waits up to 120 s (2 minutes) by default', async () => {
    const api = await start(0);
    const { out } = await run([url(api.server), url(api.server), url(api.server)], {});
    expect(out).toMatch(/waking backend and ml \(up to 120 s\)/);
  }, 60000);
});
