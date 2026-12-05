import { describe, it, expect } from 'vitest';
import { callMlInternal, requestMeasurement } from '../measureTrigger';
import { requestStore } from '../../observability/requestContext';

// Order of 2026-12-05, phase B: the request id travels backend -> ml-service in the x-request-id header, so one id is in the logs of both.
const SECRET = 's'.repeat(40);
const recorder = () => {
    const seen: Array<Record<string, string>> = [];
    const fetchImpl = (async (_url: string, init: { headers: Record<string, string> }) => {
        seen.push(init.headers);
        return new Response(JSON.stringify({ measured: 0, pending: 0 }), { status: 200 });
    }) as unknown as typeof fetch;
    return { seen, fetchImpl };
};

describe('x-request-id to the ml-service', () => {
    it('callMlInternal sends the id of the request being handled', async () => {
        const { seen, fetchImpl } = recorder();
        await requestStore.run({ requestId: 'req-12345678' }, () => callMlInternal('/internal/verify-v2', 'acct-1', { baseUrl: 'http://ml', secret: SECRET, fetchImpl }));
        expect(seen[0]['x-request-id']).toBe('req-12345678');
        expect(seen[0].Authorization).toMatch(/^Bearer /);
    });

    it('requestMeasurement sends it too', async () => {
        const { seen, fetchImpl } = recorder();
        await requestStore.run({ requestId: 'req-abcdefgh' }, () => requestMeasurement('acct-1', { baseUrl: 'http://ml', secret: SECRET, fetchImpl, sleep: async () => {} }));
        expect(seen.length).toBeGreaterThan(0);
        expect(seen[0]['x-request-id']).toBe('req-abcdefgh');
    });

    it('sends no id outside a request (a scheduled job has none to forward)', async () => {
        const { seen, fetchImpl } = recorder();
        await callMlInternal('/internal/verify-v2', 'acct-1', { baseUrl: 'http://ml', secret: SECRET, fetchImpl });
        expect('x-request-id' in seen[0]).toBe(false);
    });
});
