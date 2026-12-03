import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { createApp } from '../../app';
import { SavedView } from '../../models/SavedView';
import { UsageCounter } from '../../models/UsageCounter';
import { User } from '../../models/User';

loadEnv();
const app = createApp();
const PASSWORD = 'Password123!';

/**
 * Review of server features 2: the saved views and the usage counts are the account's data, so the export carries them and deleting the
 * account removes them. Hand values: 2 views and 3 counter documents for the account, 1 view and 1 counter for another account.
 * Export: 2 views, 3 counts, none of the other account's. Delete: the account's 2 + 3 documents are gone, the other account's 1 + 1 stay.
 */
describe('saved views and usage counts follow the account (export and deletion)', () => {
    let token = ''; let id = ''; let otherId = '';
    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        const r = await request(app).post('/api/auth/register').send({ email: 'new-data-a@example.com', password: PASSWORD });
        token = r.body.accessToken; id = r.body.userId;
        otherId = (await User.create({ email: 'new-data-b@example.com', passwordHash: 'x' }))._id.toString();
        await SavedView.create([
            { accountId: id, page: 'orders', name: 'one', params: { side: 'BUY' } }, { accountId: id, page: 'fills', name: 'two', params: { symbol: 'BTCUSDT' } },
            { accountId: otherId, page: 'orders', name: 'other', params: {} },
        ]);
        await UsageCounter.create([
            { accountId: id, kind: 'sync', day: '2026-12-02', count: 2 }, { accountId: id, kind: 'sync', day: '2026-12-03', count: 1 }, { accountId: id, kind: 'signedReport', day: '2026-12-03', count: 1 },
            { accountId: otherId, kind: 'sync', day: '2026-12-03', count: 9 },
        ]);
    });
    afterAll(async () => {
        await SavedView.deleteMany({ accountId: { $in: [id, otherId] } }); await UsageCounter.deleteMany({ accountId: { $in: [id, otherId] } });
        await User.deleteMany({ email: /^new-data-/ }); await mongoose.disconnect();
    });

    it('the export carries the account\'s views and counts and no other account\'s', async () => {
        const r = await request(app).get('/api/account/export').set('Authorization', `Bearer ${token}`);
        expect(r.status).toBe(200);
        const body = JSON.parse(r.text);
        expect(body.savedViews.map((v: any) => v.name)).toEqual(['one', 'two']);
        expect(body.usageCounts).toHaveLength(3);
        expect(JSON.stringify(body.usageCounts)).not.toContain('"count":9');
    });

    it('deleting the account removes its views and counts and leaves another account\'s', async () => {
        const r = await request(app).delete('/api/account').set('Authorization', `Bearer ${token}`).send({ password: PASSWORD });
        expect(r.status).toBe(200);
        expect(await SavedView.countDocuments({ accountId: id })).toBe(0);
        expect(await UsageCounter.countDocuments({ accountId: id })).toBe(0);
        expect(await SavedView.countDocuments({ accountId: otherId })).toBe(1);
        expect(await UsageCounter.countDocuments({ accountId: otherId })).toBe(1);
    });
});
