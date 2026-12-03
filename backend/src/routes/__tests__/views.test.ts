import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { loadEnv } from '../../config/env';
import { createApp } from '../../app';
import { User } from '../../models/User';
import { SavedView } from '../../models/SavedView';

loadEnv();
const app = createApp();

/**
 * Saved views on Orders and Fills (server features 2, step 6): a name for a set of filters and a period, per account. Hand values:
 *   A saves "Big BTC buys" on orders (q BTCUSDT, side BUY, from 2024-01-01, to 2024-02-01)  -> 201, listed for A on orders, not on fills
 *   B lists orders views                                                                   -> [] (never A's)
 *   B deletes A's view by its id                                                           -> 404 and the view is still A's
 *   a parameter that is not a filter of the page (userId, token) is refused, not stored.
 *   21st view of one page for one account -> 409 view_limit (20 per page); the same name twice on one page -> 409 name_taken.
 */
describe('saved views', () => {
    let tokenA: string; let tokenB: string; let idA: string; let idB: string;
    const as = (t: string) => ({ Authorization: `Bearer ${t}` });
    const tok = (id: string) => jwt.sign({ userId: id, typ: 'access' }, process.env.JWT_ACCESS_SECRET || 'test1', { expiresIn: '15m' });
    const body = (over: Record<string, unknown> = {}) => ({ page: 'orders', name: 'Big BTC buys', params: { q: 'BTCUSDT', side: 'BUY', from: '2024-01-01', to: '2024-02-01' }, ...over });

    beforeAll(async () => {
        await mongoose.connect(process.env.MONGODB_URI!);
        await SavedView.syncIndexes();
        idA = (await User.create({ email: `test_views_a_${Date.now()}@example.com`, passwordHash: 'x' }))._id.toString();
        idB = (await User.create({ email: `test_views_b_${Date.now()}@example.com`, passwordHash: 'x' }))._id.toString();
        tokenA = tok(idA); tokenB = tok(idB);
    });
    const clean = () => SavedView.deleteMany({ accountId: { $in: [idA, idB] } });
    beforeEach(async () => { await clean(); });
    afterAll(async () => { await clean(); await User.deleteMany({ email: /^test_views_/ }); await mongoose.disconnect(); });

    it('needs a signed-in account on every route', async () => {
        expect((await request(app).get('/api/views?page=orders')).status).toBe(401);
        expect((await request(app).post('/api/views').send(body())).status).toBe(401);
        expect((await request(app).delete('/api/views/507f1f77bcf86cd799439011')).status).toBe(401);
    });

    it('saves a view and lists it for that account and that page only', async () => {
        const made = await request(app).post('/api/views').set(as(tokenA)).send(body());
        expect(made.status).toBe(201);
        expect(made.body).toMatchObject({ page: 'orders', name: 'Big BTC buys', params: { q: 'BTCUSDT', side: 'BUY', from: '2024-01-01', to: '2024-02-01' } });
        expect(typeof made.body.id).toBe('string');
        expect(JSON.stringify(made.body)).not.toContain(idA);                         // the account id is never returned
        const list = await request(app).get('/api/views?page=orders').set(as(tokenA));
        expect(list.body.views.map((v: any) => v.name)).toEqual(['Big BTC buys']);
        expect((await request(app).get('/api/views?page=fills').set(as(tokenA))).body.views).toEqual([]);
    });

    it("one account cannot list or delete another's views", async () => {
        const made = await request(app).post('/api/views').set(as(tokenA)).send(body());
        expect((await request(app).get('/api/views?page=orders').set(as(tokenB))).body.views).toEqual([]);
        const del = await request(app).delete(`/api/views/${made.body.id}`).set(as(tokenB));
        expect(del.status).toBe(404);
        expect(await SavedView.countDocuments({ accountId: idA })).toBe(1);
        expect((await request(app).delete(`/api/views/${made.body.id}`).set(as(tokenA))).status).toBe(200);
        expect(await SavedView.countDocuments({ accountId: idA })).toBe(0);
    });

    it('lets two accounts use the same name', async () => {
        expect((await request(app).post('/api/views').set(as(tokenA)).send(body())).status).toBe(201);
        expect((await request(app).post('/api/views').set(as(tokenB)).send(body())).status).toBe(201);
    });

    it('refuses what is not a view: a bad page or name, a parameter that is not a filter, a long value', async () => {
        const post = (b: unknown) => request(app).post('/api/views').set(as(tokenA)).send(b as object);
        expect((await post(body({ page: 'costs' }))).status).toBe(400);
        expect((await post(body({ name: '' }))).status).toBe(400);
        expect((await post(body({ name: 'x'.repeat(41) }))).status).toBe(400);
        expect((await post(body({ params: { userId: 'demo-moderate' } }))).status).toBe(400);
        expect((await post(body({ params: { q: 'x'.repeat(101) } }))).status).toBe(400);
        expect((await post(body({ params: { side: 'LONG' } }))).status).toBe(400);
        expect((await post(body({ params: { from: '2024-13-01', to: '2024-02-01' } }))).status).toBe(400);
        expect((await post(body({ page: 'fills', params: { q: 'BTC' } }))).status).toBe(400);   // q is an Orders filter, not a Fills one
        expect(await SavedView.countDocuments({ accountId: idA })).toBe(0);
    });

    it('refuses the same name twice on one page and a 21st view', async () => {
        expect((await request(app).post('/api/views').set(as(tokenA)).send(body())).status).toBe(201);
        const dup = await request(app).post('/api/views').set(as(tokenA)).send(body());
        expect(dup.status).toBe(409); expect(dup.body.error).toBe('name_taken');
        for (let i = 1; i < 20; i++) expect((await request(app).post('/api/views').set(as(tokenA)).send(body({ name: `v${i}` }))).status).toBe(201);
        const over = await request(app).post('/api/views').set(as(tokenA)).send(body({ name: 'one more' }));
        expect(over.status).toBe(409); expect(over.body.error).toBe('view_limit');
        expect((await request(app).post('/api/views').set(as(tokenA)).send(body({ page: 'fills', name: 'other page', params: { symbol: 'BTCUSDT' } }))).status).toBe(201);
    });

    it('a bad id on delete is 404, never a server error', async () => {
        expect((await request(app).delete('/api/views/not-an-id').set(as(tokenA))).status).toBe(404);
    });
});
