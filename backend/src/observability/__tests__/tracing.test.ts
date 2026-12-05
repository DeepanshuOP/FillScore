import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import path from 'path';
import { spawnSync } from 'child_process';
import { trace } from '@opentelemetry/api';
import { startTracing, tracingEndpoint } from '../tracing';

// Order of 2026-12-05, phase B. Secrets are made at run time: no secret literal is committed.
const secret = () => crypto.randomBytes(12).toString('hex');

describe('tracing is off by default', () => {
    it.each([[{}], [{ OTEL_EXPORTER_OTLP_ENDPOINT: '' }], [{ OTEL_EXPORTER_OTLP_ENDPOINT: '   ' }]])('no endpoint (%j): nothing starts, no provider is registered', (env) => {
        expect(tracingEndpoint(env as NodeJS.ProcessEnv)).toBeNull();
        expect(startTracing(env as NodeJS.ProcessEnv)).toBeNull();
        const span = trace.getTracer('probe').startSpan('x');
        expect(span.isRecording()).toBe(false);                    // the API's no-op tracer: no SDK provider took over
        expect(span.spanContext().traceId).toBe('00000000000000000000000000000000');
    });
    it('either endpoint variable turns it on', () => {
        expect(tracingEndpoint({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318' } as never)).toBe('http://localhost:4318');
        expect(tracingEndpoint({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'http://localhost:4318/v1/traces' } as never)).toBe('http://localhost:4318/v1/traces');
    });
});

describe('tracing on (a child process: the http instrumentation patches `http` only when it is required after tracing starts)', () => {
    it('continues the caller\'s W3C trace, forwards traceparent on an outbound fetch, and exports no query string or header', () => {
        const token = secret();
        const traceId = crypto.randomBytes(16).toString('hex');
        const parentSpan = crypto.randomBytes(8).toString('hex');
        const child = spawnSync(process.execPath, ['-r', 'ts-node/register/transpile-only', path.join(__dirname, 'fixtures', 'tracingChild.ts'), traceId, parentSpan, token], {
            encoding: 'utf8', timeout: 60_000, cwd: path.resolve(__dirname, '../../..'),
            env: { ...process.env, OTEL_EXPORTER_OTLP_ENDPOINT: '', NODE_ENV: 'test' },
        });
        expect(child.stderr).toBe('');
        const line = child.stdout.split('\n').find(l => l.startsWith('RESULT '));
        expect(line, child.stdout).toBeDefined();
        const result = JSON.parse(line!.slice('RESULT '.length)) as { traceparentSeen: string | null; spans: Array<{ name: string; traceId: string; attributes: Record<string, unknown>; events: unknown[] }> };

        // the downstream saw a traceparent of the SAME trace (carried from the inbound request through the outbound fetch), with a new span id
        expect(result.traceparentSeen).toMatch(new RegExp(`^00-${traceId}-[0-9a-f]{16}-01$`));
        expect(result.traceparentSeen).not.toContain(parentSpan);
        // the inbound server span and the outbound client span are both in that trace
        const ours = result.spans.filter(s => s.traceId === traceId);
        expect(ours.length).toBeGreaterThanOrEqual(2);
        // nothing sensitive in any exported span, and the query string is gone from the URL attributes
        const dump = JSON.stringify(result.spans.map(s => ({ n: s.name, a: s.attributes, e: s.events })));
        expect(dump).not.toContain(token);
        expect(dump).not.toMatch(/authorization|cookie/i);
        expect(dump).not.toContain('dl=');
    });
});
