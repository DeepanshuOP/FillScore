// Run by tracing.test.ts in a child process (not a test itself). It needs its own process because the http instrumentation patches the
// `http` module when it is first required AFTER tracing starts; inside a test runner the module is already loaded.
// Prints one JSON line: what the downstream server saw, and every exported span (after redaction).
import { startTracing } from '../../tracing';

interface Span { name: string; attributes: Record<string, unknown>; events: unknown[]; spanContext(): { traceId: string } }

async function main() {
    const [traceId, parentSpan, token] = process.argv.slice(2);
    const exported: Span[] = [];
    const handle = startTracing({ OTEL_SERVICE_NAME: 'fillscore-backend-test' } as never, {
        export: (spans: never[], cb: (r: { code: number }) => void) => { exported.push(...(spans as unknown as Span[])); cb({ code: 0 }); },
        shutdown: async () => {},
    });
    if (!handle) throw new Error('tracing did not start');
    // required only now, after tracing started
    const http = require('http') as typeof import('http');
    const net = require('net') as typeof import('net');
    const seen: Record<string, string | string[] | undefined>[] = [];
    const downstream = http.createServer((req, res) => { seen.push(req.headers); res.end('ok'); });
    await new Promise<void>(r => downstream.listen(0, '127.0.0.1', r));
    const downstreamPort = (downstream.address() as import('net').AddressInfo).port;
    const upstream = http.createServer(async (_req, res) => {
        await fetch(`http://127.0.0.1:${downstreamPort}/x?inner=${token}`, { headers: { Authorization: `Bearer ${token}` } });
        res.end('done');
    });
    await new Promise<void>(r => upstream.listen(0, '127.0.0.1', r));
    const upstreamPort = (upstream.address() as import('net').AddressInfo).port;

    // A raw socket, not fetch: this process is instrumented too, and an instrumented client would replace our traceparent with its own.
    await new Promise<void>((resolve, reject) => {
        const sock = net.connect(upstreamPort, '127.0.0.1', () => {
            const headers: Record<string, string> = {
                Host: `127.0.0.1:${upstreamPort}`, Connection: 'close', traceparent: `00-${traceId}-${parentSpan}-01`,
                Authorization: `Bearer ${token}`, Cookie: `sid=${token}`,
            };
            sock.write(`GET /api/thing?dl=${token}&token=${token} HTTP/1.1\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
        });
        sock.on('data', () => {});
        sock.on('end', () => resolve());
        sock.on('error', reject);
    });
    await new Promise<void>(r => upstream.close(() => r()));
    await new Promise<void>(r => downstream.close(() => r()));
    await handle.shutdown();            // flushes the batch processor
    process.stdout.write(`RESULT ${JSON.stringify({
        traceparentSeen: seen[0]?.traceparent ?? null,
        spans: exported.map(s => ({ name: s.name, traceId: s.spanContext().traceId, attributes: s.attributes, events: s.events })),
    })}\n`);
}

main().catch(e => { console.error(String(e?.message ?? e)); process.exit(1); });
