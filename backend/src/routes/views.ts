import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/requireAuth';
import { SavedView } from '../models/SavedView';
import { checkView, isViewPage, MAX_VIEWS_PER_PAGE } from '../services/savedViews';

/**
 * Saved views of the Orders and Fills pages (server features 2, step 6). Every query carries the signed-in account's id, taken from the
 * token and from nothing the request says, so a view of another account is never listed, read or deleted. Demo accounts keep their
 * views in the browser: they have no token and so no route here.
 */
export const viewsRouter = Router();

const limiter = rateLimit({ windowMs: 60 * 1000, max: 60, message: { error: 'Too many requests, please try again later.' } });

const publicView = (d: { _id: unknown; page: string; name: string; params: Record<string, string>; createdAt: Date }) =>
    ({ id: String(d._id), page: d.page, name: d.name, params: d.params, createdAt: d.createdAt.toISOString() });

viewsRouter.get('/', limiter, requireAuth, async (req: Request, res: Response) => {
    const page = req.query.page;
    if (!isViewPage(page)) return res.status(400).json({ error: 'invalid_request' });
    try {
        const docs = await SavedView.find({ accountId: req.userId!, page }).sort({ createdAt: 1, _id: 1 }).lean();
        return res.status(200).json({ views: docs.map(publicView) });
    } catch (e) {
        console.error('GET /views error:', (e as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

viewsRouter.post('/', limiter, requireAuth, async (req: Request, res: Response) => {
    const { page, name, params } = (req.body ?? {}) as { page?: unknown; name?: unknown; params?: unknown };
    if (!isViewPage(page)) return res.status(400).json({ error: 'invalid_request' });
    const checked = checkView(page, name, params);
    if (!checked.ok) return res.status(400).json({ error: 'invalid_request' });
    try {
        const accountId = req.userId!;
        if ((await SavedView.countDocuments({ accountId, page })) >= MAX_VIEWS_PER_PAGE) return res.status(409).json({ error: 'view_limit' });
        const doc = await SavedView.create({ accountId, page, name: checked.name, params: checked.params });
        return res.status(201).json(publicView(doc.toObject() as never));
    } catch (e) {
        if ((e as { code?: number })?.code === 11000) return res.status(409).json({ error: 'name_taken' });
        console.error('POST /views error:', (e as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});

viewsRouter.delete('/:id', limiter, requireAuth, async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ error: 'not_found' });
    try {
        const r = await SavedView.deleteOne({ _id: id, accountId: req.userId! });   // the owner's id is part of the filter
        return r.deletedCount === 0 ? res.status(404).json({ error: 'not_found' }) : res.status(200).json({ success: true });
    } catch (e) {
        console.error('DELETE /views error:', (e as Error)?.name);
        return res.status(500).json({ error: 'Internal server error' });
    }
});
