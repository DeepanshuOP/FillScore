import { describe, it, expect, vi, afterEach } from 'vitest';
import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { accountExists } from '../onboarding';
import { User } from '../../models/User';

// Audit 2026-12, F-02: Express 4 does not catch a rejected promise from an async middleware, and Node 26 ends the process on an
// unhandled rejection. So a database error inside `accountExists` must end as a 500 answer, never as a rejected promise.
// The database error is simulated (a real outage cannot be produced inside a test): User.exists rejects once.
afterEach(() => { vi.restoreAllMocks(); });

const fakeRes = () => {
    const res = { statusCode: 0, body: undefined as unknown, status(c: number) { this.statusCode = c; return this; }, json(b: unknown) { this.body = b; return this; } };
    return res;
};

describe('accountExists when the database fails', () => {
    it('answers 500 and does not call next, and the returned promise does not reject', async () => {
        vi.spyOn(User, 'exists').mockRejectedValue(new Error('MongoNetworkTimeoutError: simulated'));
        const res = fakeRes();
        const next = vi.fn();
        const req = { userId: new mongoose.Types.ObjectId().toString() } as unknown as Request;
        await expect(accountExists(req, res as unknown as Response, next)).resolves.toBeUndefined();
        expect(res.statusCode).toBe(500);
        expect(res.body).toEqual({ error: 'internal_error' });
        expect(next).not.toHaveBeenCalled();
    });

    it('still answers 401 for an account that does not exist, and calls next for one that does', async () => {
        const id = new mongoose.Types.ObjectId().toString();
        vi.spyOn(User, 'exists').mockResolvedValueOnce(null as never);
        const gone = fakeRes(); const nextGone = vi.fn();
        await accountExists({ userId: id } as unknown as Request, gone as unknown as Response, nextGone);
        expect(gone.statusCode).toBe(401);
        expect(nextGone).not.toHaveBeenCalled();

        vi.spyOn(User, 'exists').mockResolvedValueOnce({ _id: id } as never);
        const here = fakeRes(); const nextHere = vi.fn();
        await accountExists({ userId: id } as unknown as Request, here as unknown as Response, nextHere);
        expect(nextHere).toHaveBeenCalledOnce();
    });
});
