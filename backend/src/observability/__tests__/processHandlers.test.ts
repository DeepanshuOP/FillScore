import { describe, it, expect, vi, afterEach } from 'vitest';
import { installProcessHandlers, uninstallProcessHandlers } from '../processHandlers';

// Audit 2026-12, F-02 (second line of defence): a rejection nobody caught is logged by name only (never the whole error, which can carry a
// connection string or a request body) and does not end the process. Installing twice adds one listener, not two.
afterEach(() => { uninstallProcessHandlers(); vi.restoreAllMocks(); });

describe('installProcessHandlers', () => {
    it('logs only the error name for an unhandled rejection, and an unknown reason as "non-error"', () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        installProcessHandlers();
        const err = new TypeError('secret mongodb+srv://user:pass@host/db');
        process.emit('unhandledRejection', err, Promise.resolve());
        process.emit('unhandledRejection', 'a string reason', Promise.resolve());
        expect(log).toHaveBeenCalledTimes(2);
        expect(log.mock.calls[0]).toEqual(['[process] unhandled rejection', 'TypeError']);
        expect(log.mock.calls[1]).toEqual(['[process] unhandled rejection', 'non-error']);
        expect(JSON.stringify(log.mock.calls)).not.toContain('pass@host');
    });

    it('adds one listener however often it is installed', () => {
        const before = process.listenerCount('unhandledRejection');
        installProcessHandlers(); installProcessHandlers();
        expect(process.listenerCount('unhandledRejection')).toBe(before + 1);
    });
});
