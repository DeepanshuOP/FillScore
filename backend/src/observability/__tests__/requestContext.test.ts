import { describe, it, expect } from 'vitest';
import { requestStore, tagLine, installRequestIdLogging } from '../requestContext';

const ID = 'req-12345678';

describe('tagLine', () => {
    it('adds requestId to a JSON object line and keeps it one JSON line', () => {
        const out = tagLine([JSON.stringify({ msg: 'request', status: 200 })], ID);
        expect(JSON.parse(out[0] as string)).toEqual({ msg: 'request', status: 200, requestId: ID });
    });
    it('adds traceId to a JSON line only when there is one, and never overwrites one', () => {
        expect(JSON.parse(tagLine(['{"a":1}'], ID, 'abc')[0] as string)).toEqual({ a: 1, requestId: ID, traceId: 'abc' });
        expect(JSON.parse(tagLine(['{"a":1,"traceId":"keep"}'], ID, 'abc')[0] as string).traceId).toBe('keep');
    });
    it('prefixes a plain text line', () => {
        expect(tagLine(['Unhandled Error: X'], ID)).toEqual([`[requestId=${ID}] Unhandled Error: X`]);
        expect(tagLine(['hello'], ID, 'tt')).toEqual([`[requestId=${ID} traceId=tt] hello`]);
    });
    it('keeps the remaining arguments and tags a non-string first argument', () => {
        expect(tagLine(['a', 1, { b: 2 }], ID)).toEqual([`[requestId=${ID}] a`, 1, { b: 2 }]);
        expect(tagLine([{ b: 2 }], ID)).toEqual([`[requestId=${ID}]`, { b: 2 }]);
    });
    it('leaves a line that already holds the id alone', () => {
        const line = `[RequestID: ${ID}] Unhandled Error: X`;
        expect(tagLine([line], ID)).toEqual([line]);
    });
    it('a line starting with { that is not JSON gets the prefix', () => {
        expect(tagLine(['{not json'], ID)).toEqual([`[requestId=${ID}] {not json`]);
    });
});

describe('installRequestIdLogging', () => {
    const fakeConsole = () => {
        const lines: unknown[][] = [];
        const c = {} as Record<string, unknown>;
        for (const m of ['log', 'info', 'warn', 'error', 'debug']) c[m] = (...a: unknown[]) => { lines.push([m, ...a]); };
        return { c: c as unknown as Console, lines };
    };

    it('tags every method inside a request context and nothing outside it', async () => {
        const { c, lines } = fakeConsole();
        installRequestIdLogging(c, () => undefined);
        c.log('outside');
        await requestStore.run({ requestId: ID }, async () => {
            c.log('a'); c.info('b'); c.warn('c'); c.error('d'); c.debug('e');
            await Promise.resolve();
            c.log('after await');                          // the context survives an await
        });
        expect(lines).toEqual([
            ['log', 'outside'],
            ['log', `[requestId=${ID}] a`], ['info', `[requestId=${ID}] b`], ['warn', `[requestId=${ID}] c`],
            ['error', `[requestId=${ID}] d`], ['debug', `[requestId=${ID}] e`], ['log', `[requestId=${ID}] after await`],
        ]);
    });

    it('two concurrent requests never swap ids', async () => {
        const { c, lines } = fakeConsole();
        installRequestIdLogging(c, () => undefined);
        // The message names the owner by a marker, not by the id: a line that already holds its own id is left alone (tested above).
        const run = (owner: string, id: string) => requestStore.run({ requestId: id }, async () => {
            await new Promise(r => setTimeout(r, owner === 'A' ? 5 : 1));
            c.log(`line of ${owner}`);
        });
        await Promise.all([run('A', 'req-aaaaaaaa'), run('B', 'req-bbbbbbbb')]);
        expect(lines.map(l => l[1]).sort()).toEqual(['[requestId=req-aaaaaaaa] line of A', '[requestId=req-bbbbbbbb] line of B']);
    });
});
