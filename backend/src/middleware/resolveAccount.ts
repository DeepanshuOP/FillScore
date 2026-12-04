import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt';
import { verifyDownloadToken, DownloadKind } from '../utils/downloadToken';
import { authenticateKey, appendRequestLog } from '../services/apiKeys';

declare global {
    namespace Express {
        interface Request {
            accountId?: string;
            isDemo?: boolean;
        }
    }
}

// The three known demo users: demo-disciplined, demo-moderate, demo-aggressive (rebuilt from real prints in M2).
// demo-bybit, demo-okx and demo-multi were removed from the product on 2026-11-13 (Deepanshu's decision 8);
// their Atlas data is kept. demo-bybit returns in M6 with Bybit measurement.
// We use an explicit anchored set rather than a loose prefix match (like `startsWith('demo-')`)
// to strictly prevent parameter injection, path traversal (e.g. 'demo-../admin'), or loose matching bugs.
export const VALID_DEMO_USERS = new Set([
    'demo-disciplined',
    'demo-moderate',
    'demo-aggressive'
]);

const READ_METHODS =new Set(['GET', 'HEAD', 'OPTIONS']);

export const resolveAccount = (req: Request, res: Response, next: NextFunction): void => {
    // Extract requested user from query, params, or body
    const requestedUserId = req.query.userId || req.params.userId || req.body?.userId;

    if (requestedUserId) {
        if (typeof requestedUserId === 'string' && VALID_DEMO_USERS.has(requestedUserId)) {
            // F-08: demo accounts are read-only. Any mutating request on one is refused.
            if (!READ_METHODS.has(req.method)) {
                res.status(403).json({ error: 'demo_read_only' });
                return;
            }
            // Rule 1 & 2: Valid demo slug requested - resolves accountId to slug and isDemo to true
            req.accountId = requestedUserId;
            req.isDemo = true;
            return next();
        } else {
            // Rule 5 & 6: NON-demo userId or malicious demo-ish string requested -> 403 Forbidden
            res.status(403).json({ error: 'Forbidden: Invalid userId or unauthorized access' });
            return;
        }
    }

    // Rule 3 & 4: NO explicit userId parameter provided -> must authenticate via token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing or invalid authorization header' });
        return;
    }

    const token = authHeader.split(' ')[1];
    if (token.startsWith('fsk_')) {
        // A personal API key (item 15): read-only, GET and HEAD on the MCP tool routes, rate-limited per key. The account is the
        // key's owner. Any other route that reads a login token (requireAuth) refuses a key.
        const startedAt = Date.now();
        authenticateKey(token, req.method, `${req.baseUrl}${req.path}`).then((r) => {
            if (r.keyId) {
                // C2: X-RateLimit-* on every answer to a request made with a known key, and the key's log of its last 100 requests
                // (written after the answer is sent, so it adds nothing to the latency; a failed write is not allowed to affect the request).
                res.setHeader('X-RateLimit-Limit', String(r.rate!.limit));
                res.setHeader('X-RateLimit-Remaining', String(r.rate!.remaining));
                res.setHeader('X-RateLimit-Reset', String(r.rate!.resetS));
                const keyId = r.keyId;
                res.on('finish', () => {
                    appendRequestLog(keyId, { at: new Date(startedAt), route: `${req.baseUrl}${req.route?.path ?? req.path}`, status: res.statusCode, latencyMs: Date.now() - startedAt }).catch(() => undefined);
                });
            }
            if (!r.ok) {
                if (r.retryAfterS) res.setHeader('Retry-After', String(r.retryAfterS));
                res.status(r.status).json(r.requiredScope ? { error: r.error, requiredScope: r.requiredScope } : { error: r.error });
                return;
            }
            req.accountId = r.userId;
            req.isDemo = false;
            next();
        }).catch(() => { res.status(500).json({ error: 'Internal Server Error' }); });
        return;
    }
    try {
        const payload = verifyAccessToken(token);
        req.accountId = payload.userId;
        req.isDemo = false;
        return next();
    } catch (err) {
        res.status(401).json({ error: 'Invalid or expired access token' });
        return;
    }
};

/**
 * For endpoints opened with window.open. A `dl` token (see utils/downloadToken.ts) identifies a
 * signed-in user for that one kind of download; without one it behaves like resolveAccount, so
 * the demo flow is unchanged. A `dl` token cannot be combined with a userId parameter.
 */
export const resolveDownloadAccount = (kind: DownloadKind) =>
    (req: Request, res: Response, next: NextFunction): void => {
        const dl = req.query.dl;
        if (dl === undefined) {
            return resolveAccount(req, res, next);
        }

        if (req.query.userId !== undefined) {
            res.status(403).json({ error: 'Forbidden: Invalid userId or unauthorized access' });
            return;
        }

        try {
            if (typeof dl !== 'string') throw new Error('invalid_download_token');
            req.accountId = verifyDownloadToken(dl, kind).userId;
            req.isDemo = false;
            return next();
        } catch {
            res.status(401).json({ error: 'Invalid or expired download link' });
        }
    };
