import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { createApp } from '../../app';
import { Job } from '../../models/Job';
import { User } from '../../models/User';
import { enqueue } from '../../jobs/queue';

loadEnv();
const app = createApp();
const PASSWORD = 'Password123!';

/**
 * Order of 2026-12-05, C1: queued and finished jobs are the account's data, so erasing the account removes them.
 * Hand values: 2 jobs (one sync, one review) for the account and 1 for another account; after the delete 0 and 1 remain.
 */
describe('deleting the account removes its jobs', () => {
    let token = ''; let id = ''; let otherId = '';
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await Job.init();
        const r = await request(app).post('/api/auth/register').send({ email: 'jobs-del-a@example.com', password: PASSWORD });
        token = r.body.accessToken; id = r.body.userId;
        otherId = (await User.create({ email: 'jobs-del-b@example.com', passwordHash: 'x' }))._id.toString();
        const far = new Date(Date.now() + 86_400_000);    // never due: no worker touches them
        await enqueue({ accountId: id, type: 'sync', idempotencyKey: 'del-key-0001', runAt: far });
        await enqueue({ accountId: id, type: 'review', idempotencyKey: 'del-key-0002', runAt: far });
        await enqueue({ accountId: otherId, type: 'sync', idempotencyKey: 'del-key-0001', runAt: far });
    });
    afterAll(async () => {
        await Job.deleteMany({ accountId: { $in: [id, otherId] } });
        await User.deleteMany({ email: /^jobs-del-/ }); await mongoose.disconnect();
    });

    it('removes the account\'s jobs and leaves another account\'s', async () => {
        expect(await Job.countDocuments({ accountId: id })).toBe(2);
        const r = await request(app).delete('/api/account').set('Authorization', `Bearer ${token}`).send({ password: PASSWORD });
        expect(r.status).toBe(200);
        expect(await Job.countDocuments({ accountId: id })).toBe(0);
        expect(await Job.countDocuments({ accountId: otherId })).toBe(1);
    });
});
