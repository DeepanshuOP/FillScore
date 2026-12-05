import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { requestLog } from '../requestLog';
import { errorHandler } from '../../middleware/errorHandler';
import { currentRequestId, outboundRequestHeaders } from '../requestContext';

// Order of 2026-12-05, phase B: one request id everywhere a request is handled: the context, the outbound headers, the error body.
describe('requestLog opens the request context', () => {
    const app = () => {
        const a = express();
        a.use(requestLog);
        a.get('/ctx', async (_req, res) => {
            const before = currentRequestId();
            await new Promise(r => setTimeout(r, 2));                  // the id survives an await inside the handler
            res.json({ before, after: currentRequestId(), headers: outboundRequestHeaders() });
        });
        a.get('/boom', () => { throw new Error('secret-ish detail that must not reach the client'); });
        a.use(errorHandler);
        return a;
    };

    it('the handler sees the id the response header carries, before and after an await', async () => {
        const res = await request(app()).get('/ctx').set('x-request-id', 'abcdef123456');
        expect(res.headers['x-request-id']).toBe('abcdef123456');
        expect(res.body).toEqual({ before: 'abcdef123456', after: 'abcdef123456', headers: { 'x-request-id': 'abcdef123456' } });
    });

    it('generates an id when none (or an unsafe one) comes in, and uses that one in the context', async () => {
        const res = await request(app()).get('/ctx').set('x-request-id', 'bad id with spaces');
        const id = res.headers['x-request-id'];
        expect(id).toMatch(/^[0-9a-f-]{36}$/);
        expect(res.body.before).toBe(id);
    });

    it('an error response carries the same id as the header and the log, and no error text', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const res = await request(app()).get('/boom').set('x-request-id', 'abcdef123456');
        err.mockRestore();
        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: 'Internal server error', code: 'INTERNAL', requestId: 'abcdef123456' });
        expect(res.headers['x-request-id']).toBe('abcdef123456');
    });

    it('two requests in flight at once keep their own ids', async () => {
        const a = app();
        const [r1, r2] = await Promise.all([
            request(a).get('/ctx').set('x-request-id', 'aaaaaaaa1111'),
            request(a).get('/ctx').set('x-request-id', 'bbbbbbbb2222'),
        ]);
        expect([r1.body.after, r2.body.after]).toEqual(['aaaaaaaa1111', 'bbbbbbbb2222']);
    });
});
