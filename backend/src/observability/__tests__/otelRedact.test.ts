import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { redactUrl, redactAttributes, redactSpan, RedactingExporter } from '../otelRedact';

// Secrets are made at run time: no secret literal sits in a committed file.
const secret = () => crypto.randomBytes(12).toString('hex');

describe('redactUrl', () => {
    it('drops the query string, the fragment and user:password', () => {
        const t = secret();
        expect(redactUrl(`https://u:${t}@api.example.com/v1/x?dl=${t}&token=${t}#frag`)).toBe('https://api.example.com/v1/x');
    });
    it('leaves a plain path and a route template alone', () => {
        expect(redactUrl('/api/audit/orders-summary')).toBe('/api/audit/orders-summary');
        expect(redactUrl('GET /api/audit/:id')).toBe('GET /api/audit/:id');
    });
    it('cuts a path that carries only a query', () => {
        expect(redactUrl('/api/x?a=1')).toBe('/api/x');
    });
});

describe('redactAttributes', () => {
    it('drops header attributes, url.query and a database statement', () => {
        const t = secret();
        const out = redactAttributes({
            'http.request.header.authorization': `Bearer ${t}`,
            'http.response.header.set-cookie': t,
            'http.request.headers': t,
            'url.query': `token=${t}`,
            'db.query.text': `{"apiKey":"${t}"}`,
            'db.statement': `{"x":"${t}"}`,
            'http.method': 'GET',
        });
        expect(out).toEqual({ 'http.method': 'GET' });
    });

    it('strips the query from every URL attribute name in use', () => {
        const t = secret();
        const out = redactAttributes({
            'url.full': `https://h.example/a?token=${t}`,
            'http.url': `https://h.example/b?dl=${t}`,
            'http.target': `/c?code=${t}`,
            'url.path': '/d',
        });
        expect(out).toEqual({ 'url.full': 'https://h.example/a', 'http.url': 'https://h.example/b', 'http.target': '/c', 'url.path': '/d' });
    });

    it('filters the value of an attribute named like a secret, and secret shapes inside text', () => {
        const t = secret();
        const out = redactAttributes({
            'app.api_key': t,
            'app.note': `mongodb+srv://user:${t}@cluster.example/db failed for owner@example.com`,
            'app.auth': `Bearer ${t}`,
            'app.count': 3,
            'app.list': ['ok', `Basic ${t}`],
            'gen_ai.usage.input_tokens': 11,
        });
        expect(out['gen_ai.usage.input_tokens']).toBe(11);   // a number is kept although the name holds "token": a count, not a credential
        expect(out['app.api_key']).toBe('[Filtered]');
        expect(out['app.note']).toBe('[Filtered] failed for [Filtered]');
        expect(out['app.auth']).toBe('[Filtered]');
        expect(out['app.count']).toBe(3);
        expect(out['app.list']).toEqual(['ok', '[Filtered]']);
        expect(JSON.stringify(out)).not.toContain(t);
    });
});

describe('redactSpan and RedactingExporter', () => {
    const makeSpan = (t: string) => ({
        name: `GET https://h.example/x?token=${t}`,
        attributes: { 'url.full': `https://h.example/x?token=${t}`, 'http.request.header.authorization': `Bearer ${t}`, 'http.method': 'GET' },
        events: [{ name: 'exception', attributes: { 'exception.message': `failed Bearer ${t}` } }],
    });

    it('leaves no secret in name, attributes or event attributes, and does not change the original', () => {
        const t = secret();
        const span = makeSpan(t);
        const red = redactSpan(span);
        expect(JSON.stringify({ n: red.name, a: red.attributes, e: red.events })).not.toContain(t);
        expect(red.name).toBe('GET https://h.example/x');
        expect(red.attributes).toEqual({ 'url.full': 'https://h.example/x', 'http.method': 'GET' });
        expect(red.events[0].attributes).toEqual({ 'exception.message': 'failed [Filtered]' });
        expect(JSON.stringify(span)).toContain(t);          // the original span object is untouched
    });

    it('the exporter hands only redacted spans to the inner exporter', async () => {
        const t = secret();
        const seen: unknown[] = [];
        const inner = {
            export: (spans: unknown[], cb: (r: { code: number }) => void) => { seen.push(...spans); cb({ code: 0 }); },
            shutdown: async () => {},
        };
        const exp = new RedactingExporter(inner as never);
        await new Promise<void>(resolve => exp.export([makeSpan(t)] as never, () => resolve()));
        expect(seen).toHaveLength(1);
        const s = seen[0] as ReturnType<typeof makeSpan>;
        expect(JSON.stringify({ n: s.name, a: s.attributes, e: s.events })).not.toContain(t);
    });
});
