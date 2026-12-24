/**
 * The OpenAPI 3.1 description of the backend's HTTP API (orders of 2026-12-03, fifth, C1). Hand-written as a table of operations and
 * expanded into the document below; `openapi.test.ts` fails when a route the app serves is missing here, or when this table names a route
 * the app does not serve, so the description cannot drift from `listRoutes(createApp())`.
 *
 * Auth kinds: `public` (no token), `jwt` (a login token only), `read` (a login token, a personal API key with the scope named in `scope`,
 * or, with `userId=demo-*`, no token: demo accounts are read-only). Words follow the product rules: a finding about the past, no advice.
 */
export type AuthKind = 'public' | 'jwt' | 'read';
export type KeyScope = 'read:orders' | 'read:fills' | 'read:score' | 'read:reports';
export interface Op {
    m: 'get' | 'post' | 'patch' | 'delete';
    p: string;                 // express style, with :param
    tag: string;
    summary: string;
    auth: AuthKind;
    scope?: KeyScope;          // for `read`: the key scope that allows it (absent: a key cannot call it)
    query?: string[];          // names of the shared query parameters below
    body?: boolean;
}

const WINDOW = ['from', 'to', 'compare'];
export const OPS: Op[] = [
    // service
    { m: 'get', p: '/health', tag: 'Service', summary: 'Liveness of the API process', auth: 'public' },
    { m: 'get', p: '/ready', tag: 'Service', summary: 'Readiness: the database answers', auth: 'public' },
    { m: 'get', p: '/version', tag: 'Service', summary: 'The deployed commit and version', auth: 'public' },
    { m: 'get', p: '/api/health', tag: 'Service', summary: 'Liveness (under /api)', auth: 'public' },
    { m: 'get', p: '/api/ready', tag: 'Service', summary: 'Readiness (under /api)', auth: 'public' },
    { m: 'get', p: '/api/version', tag: 'Service', summary: 'Version (under /api)', auth: 'public' },
    { m: 'get', p: '/api/openapi.json', tag: 'Service', summary: 'This description, as OpenAPI 3.1 JSON', auth: 'public' },
    { m: 'get', p: '/api/preflight/exchanges', tag: 'Service', summary: 'Whether each exchange answered, as measured when asked', auth: 'public' },
    // audit: orders
    { m: 'get', p: '/api/audit/orders-summary', tag: 'Orders', summary: 'Order totals, cost parts and counts for a period', auth: 'read', scope: 'read:orders', query: [...WINDOW, 'userId'] },
    { m: 'get', p: '/api/audit/orders-ledger', tag: 'Orders', summary: 'Every order with its fills summed and its total cost; optional paging and sorting by cost', auth: 'read', scope: 'read:orders', query: [...WINDOW, 'limit', 'cursor', 'sort', 'userId'] },
    { m: 'get', p: '/api/audit/cost-by-day', tag: 'Orders', summary: 'Cost per UTC day: orders, total, fees, unfilled, execution', auth: 'read', scope: 'read:orders', query: [...WINDOW, 'userId'] },
    { m: 'get', p: '/api/audit/order-months', tag: 'Orders', summary: 'The UTC months with orders and their counts', auth: 'read', scope: 'read:orders', query: ['userId'] },
    { m: 'get', p: '/api/audit/exceptions', tag: 'Orders', summary: 'Orders that met a rule, with review states', auth: 'read', scope: 'read:orders', query: ['limit', 'offset', 'includeDismissed', 'rule', 'userId'] },
    { m: 'patch', p: '/api/audit/exceptions/:orderId', tag: 'Orders', summary: 'Set the review state of one flagged order', auth: 'jwt', body: true },
    { m: 'get', p: '/api/audit/orders/:orderId/replay', tag: 'Orders', summary: 'One order replayed: its fills against public trades', auth: 'read', scope: 'read:orders', query: ['symbol', 'userId'] },
    { m: 'get', p: '/api/audit/rankings', tag: 'Orders', summary: 'Groups of orders ranked by cost, with intervals and "too few to tell"', auth: 'read', scope: 'read:orders', query: ['by', 'userId'] },
    { m: 'get', p: '/api/audit/venue-comparison', tag: 'Orders', summary: 'Matched comparison of venues', auth: 'read', scope: 'read:orders', query: ['userId'] },
    // audit: fills
    { m: 'get', p: '/api/audit/trades', tag: 'Fills', summary: 'Fills, newest first, by page or by cursor, with coverage against public trades', auth: 'read', scope: 'read:fills', query: ['from', 'to', 'symbol', 'side', 'grade', 'page', 'limit', 'cursor', 'userId'] },
    { m: 'patch', p: '/api/audit/trades/:tradeId/note', tag: 'Fills', summary: 'Set the note on one fill', auth: 'jwt', body: true },
    { m: 'get', p: '/api/audit/trades/export', tag: 'Fills', summary: 'Fills as a CSV file. Authorised by a login token, a short-lived download token in `dl` (from POST /api/audit/download-token), or a demo `userId`; an API key cannot call it', auth: 'read', query: ['exchange', 'symbol', 'dl', 'userId'] },
    // audit: scores
    { m: 'get', p: '/api/audit/v2', tag: 'Score', summary: 'The measured grade (scoring v2) with its version and integrity hash', auth: 'read', scope: 'read:score', query: [...WINDOW, 'userId'] },
    { m: 'get', p: '/api/audit/score', tag: 'Score', summary: 'The rule-based grade (scoring v1, frozen)', auth: 'read', scope: 'read:score', query: ['userId'] },
    { m: 'get', p: '/api/audit/verify', tag: 'Score', summary: 'Recompute the stored v2 score\'s integrity hash from its stored inputs', auth: 'read', scope: 'read:score', query: ['userId'] },
    { m: 'get', p: '/api/audit/coverage', tag: 'Score', summary: 'Coverage and gaps: stored fills by venue and measurement state, with the exchange history limits that applied', auth: 'read', scope: 'read:score', query: ['userId'] },
    { m: 'get', p: '/api/audit/history', tag: 'Score', summary: 'Earlier audits of the account', auth: 'read', scope: 'read:score', query: ['limit', 'userId'] },
    { m: 'get', p: '/api/audit/', tag: 'Score', summary: 'The latest stored audit', auth: 'read', scope: 'read:score', query: ['userId'] },
    { m: 'get', p: '/api/audit/analytics', tag: 'Score', summary: 'Rule-based (v1) analytics of the fills (login token or demo account; an API key cannot call it)', auth: 'read', query: ['userId'] },
    { m: 'get', p: '/api/audit/analytics/exchange-comparison', tag: 'Score', summary: 'Rule-based (v1) venue comparison (login token or demo account; an API key cannot call it)', auth: 'read', query: ['userId'] },
    { m: 'get', p: '/api/audit/analytics/whale-correlation', tag: 'Score', summary: 'Fills that coincided with large public trades (login token or demo account; an API key cannot call it)', auth: 'read', query: ['userId'] },
    { m: 'get', p: '/api/audit/coach', tag: 'Score', summary: 'Plain-language findings about past fills (login token or demo account; an API key cannot call it)', auth: 'read', query: ['userId'] },
    { m: 'post', p: '/api/audit/run', tag: 'Score', summary: 'Run the rule-based audit on the account\'s stored fills', auth: 'jwt', body: true },
    // reports and evidence
    { m: 'post', p: '/api/audit/download-token', tag: 'Reports', summary: 'A short-lived token for one file download', auth: 'jwt', body: true },
    { m: 'get', p: '/api/audit/report', tag: 'Reports', summary: 'The audit as a PDF. Authorised by a login token, a short-lived download token in `dl` (from POST /api/audit/download-token), or a demo `userId`; an API key cannot call it', auth: 'read', query: ['dl', 'userId'] },
    { m: 'get', p: '/api/audit/share/:userId', tag: 'Reports', summary: 'The public score card of a demo account', auth: 'public' },
    { m: 'get', p: '/api/evidence/pack', tag: 'Reports', summary: 'A signed evidence pack (Ed25519 manifest)', auth: 'read', scope: 'read:reports', query: ['userId'] },
    { m: 'get', p: '/api/evidence/public-key', tag: 'Reports', summary: 'The public key that verifies evidence packs', auth: 'public' },
    { m: 'post', p: '/api/evidence/verify', tag: 'Reports', summary: 'Verify a signed evidence pack', auth: 'public', body: true },
    // account
    { m: 'get', p: '/api/account/export', tag: 'Account', summary: 'Everything stored about the account, as JSON', auth: 'jwt' },
    { m: 'delete', p: '/api/account/', tag: 'Account', summary: 'Delete the account and its data', auth: 'jwt', body: true },
    { m: 'get', p: '/api/account/onboarding', tag: 'Account', summary: 'The state of each onboarding step', auth: 'jwt' },
    { m: 'get', p: '/api/account/usage', tag: 'Account', summary: 'Counts of syncs, signed reports, key calls and checked exports', auth: 'jwt' },
    { m: 'get', p: '/api/account/status', tag: 'Account', summary: 'Last sync per connection and last measurement time', auth: 'jwt' },
    { m: 'get', p: '/api/keys/', tag: 'API keys', summary: 'List the account\'s API keys', auth: 'jwt' },
    { m: 'post', p: '/api/keys/', tag: 'API keys', summary: 'Create an API key (shown once); asks for the password again', auth: 'jwt', body: true },
    { m: 'delete', p: '/api/keys/:id', tag: 'API keys', summary: 'Revoke an API key', auth: 'jwt' },
    { m: 'get', p: '/api/keys/:id/requests', tag: 'API keys', summary: 'The last 100 requests made with one key (time, route, status, latency)', auth: 'jwt' },
    { m: 'get', p: '/api/views/', tag: 'Saved views', summary: 'Saved filter views of a page', auth: 'jwt', query: ['page'] },
    { m: 'post', p: '/api/views/', tag: 'Saved views', summary: 'Store a view of the current filters', auth: 'jwt', body: true },
    { m: 'delete', p: '/api/views/:id', tag: 'Saved views', summary: 'Delete a saved view', auth: 'jwt' },
    // exchanges
    { m: 'post', p: '/api/connect/', tag: 'Exchanges', summary: 'Removed: always answers 410 Gone; use POST /api/onboarding/connect', auth: 'public', body: true },
    { m: 'post', p: '/api/onboarding/connect', tag: 'Exchanges', summary: 'Connect an exchange (a key that can trade or withdraw is refused)', auth: 'jwt', body: true },
    { m: 'delete', p: '/api/onboarding/connections/:exchange', tag: 'Exchanges', summary: 'Remove a connection and its stored key', auth: 'jwt' },
    { m: 'post', p: '/api/onboarding/sync', tag: 'Exchanges', summary: 'Queue a sync of the account\'s history as a job: 202 with syncId and jobId (an Idempotency-Key header returns the first job again); 409 while one runs', auth: 'jwt', body: true },
    { m: 'post', p: '/api/jobs/review', tag: 'Jobs', summary: 'Queue a full AI review as a job: 202 with jobId (an Idempotency-Key header returns the first job again; without one, a review of the same symbol and mode already queued or running is joined)', auth: 'jwt', body: true },
    { m: 'get', p: '/api/webhooks/', tag: 'Webhooks', summary: 'The account\'s webhook endpoints (never the signing secret)', auth: 'jwt' },
    { m: 'post', p: '/api/webhooks/', tag: 'Webhooks', summary: 'Add an endpoint for sync.completed and audit.ready (https only, public addresses only); the signing secret is returned once', auth: 'jwt', body: true },
    { m: 'get', p: '/api/webhooks/deliveries', tag: 'Webhooks', summary: 'The last 100 deliveries with each attempt\'s time, HTTP status and duration (no body, no answer)', auth: 'jwt' },
    { m: 'delete', p: '/api/webhooks/:id', tag: 'Webhooks', summary: 'Remove an endpoint', auth: 'jwt' },
    { m: 'post', p: '/api/webhooks/:id/test', tag: 'Webhooks', summary: 'Send a signed webhook.test event to one endpoint', auth: 'jwt' },
    { m: 'get', p: '/api/jobs/:id', tag: 'Jobs', summary: 'One job of the account: state (queued, leased, succeeded, dead), attempts, result or error', auth: 'jwt' },
    { m: 'get', p: '/api/jobs/:id/events', tag: 'Jobs', summary: 'Server-sent events of one job, each with an id; Last-Event-ID resumes after the last id seen; ends with an `end` event', auth: 'jwt' },
    { m: 'get', p: '/api/onboarding/sync/status', tag: 'Exchanges', summary: 'The state of the latest sync', auth: 'jwt' },
    // authentication
    { m: 'post', p: '/api/auth/register', tag: 'Authentication', summary: 'Create an account', auth: 'public', body: true },
    { m: 'post', p: '/api/auth/login', tag: 'Authentication', summary: 'Log in with email and password', auth: 'public', body: true },
    { m: 'post', p: '/api/auth/logout', tag: 'Authentication', summary: 'Log out (clears the refresh cookie)', auth: 'public' },
    { m: 'post', p: '/api/auth/refresh', tag: 'Authentication', summary: 'A new login token from the refresh cookie; 204 without a cookie', auth: 'public' },
    { m: 'get', p: '/api/auth/me', tag: 'Authentication', summary: 'The signed-in user', auth: 'jwt' },
    { m: 'post', p: '/api/auth/forgot-password', tag: 'Authentication', summary: 'Send a password reset email', auth: 'public', body: true },
    { m: 'post', p: '/api/auth/reset-password', tag: 'Authentication', summary: 'Set a new password with a reset token', auth: 'public', body: true },
    { m: 'post', p: '/api/auth/verify-email', tag: 'Authentication', summary: 'Confirm an email address with a token', auth: 'public', body: true },
    { m: 'post', p: '/api/auth/resend-verification', tag: 'Authentication', summary: 'Send the verification email again to the signed-in user', auth: 'jwt', body: true },
    { m: 'get', p: '/api/auth/github', tag: 'Authentication', summary: 'Start sign-in with GitHub (redirect)', auth: 'public' },
    { m: 'get', p: '/api/auth/github/callback', tag: 'Authentication', summary: 'GitHub sign-in callback (redirect)', auth: 'public' },
    { m: 'get', p: '/api/auth/google', tag: 'Authentication', summary: 'Start sign-in with Google (redirect)', auth: 'public' },
    { m: 'get', p: '/api/auth/google/callback', tag: 'Authentication', summary: 'Google sign-in callback (redirect)', auth: 'public' },
    { m: 'post', p: '/api/auth/oauth/exchange', tag: 'Authentication', summary: 'Exchange a one-time sign-in code for a login token', auth: 'public', body: true },
    // other
    { m: 'post', p: '/api/check/sample', tag: 'Check', summary: 'Check the committed sample broker file against public prices', auth: 'public' },
    { m: 'post', p: '/api/analytics/event', tag: 'Other', summary: 'Count a product action (no identifiers)', auth: 'public', body: true },
    { m: 'get', p: '/api/attribution/', tag: 'Other', summary: 'Cost attribution of the v1 audit (login token or demo account; an API key cannot call it)', auth: 'read', query: ['userId'] },
    { m: 'post', p: '/api/billing/checkout', tag: 'Other', summary: 'Start a checkout (404 while billing is off)', auth: 'jwt', body: true },
    { m: 'post', p: '/api/billing/webhook', tag: 'Other', summary: 'Payment provider webhook (signature checked; 404 while billing is off)', auth: 'public', body: true },
];

const QUERY: Record<string, Record<string, unknown>> = {
    from: { description: 'Start of the period, UTC, inclusive: YYYY-MM-DD or an instant ending in Z.', schema: { type: 'string' } },
    to: { description: 'End of the period, UTC, exclusive. Must be after `from`.', schema: { type: 'string' } },
    compare: { description: 'With both `from` and `to`: also return the figures of the period before.', schema: { type: 'string', enum: ['previous'] } },
    page: { description: 'Page number (1 or more).', schema: { type: 'integer', minimum: 1 } },
    limit: { description: 'Rows per page.', schema: { type: 'integer', minimum: 1 } },
    cursor: { description: 'The `nextCursor` of the answer before. Opaque.', schema: { type: 'string' } },
    sort: { description: '`cost`: highest measured cost in dollars first, orders without a measured cost last. Without it, newest first.', schema: { type: 'string', enum: ['cost'] } },
    offset: { description: 'How many listed items come before the page.', schema: { type: 'integer', minimum: 0 } },
    symbol: { description: 'Symbol, for example BTCUSDT.', schema: { type: 'string' } },
    side: { description: 'BUY, SELL or ALL.', schema: { type: 'string', enum: ['BUY', 'SELL', 'ALL'] } },
    grade: { description: 'Rule-based grade filter.', schema: { type: 'string', enum: ['A', 'B', 'C', 'D', 'F', 'ALL'] } },
    by: { description: 'Group by symbol or by hour.', schema: { type: 'string', enum: ['symbol', 'hour'] } },
    exchange: { description: 'Exchange filter.', schema: { type: 'string' } },
    rule: { description: 'Only the orders that met this rule. The totals, states and rule counts stay the whole queue\'s.', schema: { type: 'string', enum: ['above-expected-interval', 'unfilled-cost', 'high-total-cost'] } },
    includeDismissed: { description: '1 to list flagged orders already dismissed too.', schema: { type: 'string', enum: ['0', '1'] } },
    dl: { description: 'A short-lived download token from POST /api/audit/download-token, for a browser download that cannot send an Authorization header.', schema: { type: 'string' } },
    userId: { description: 'A demo account id (`demo-moderate`, `demo-aggressive`, `demo-disciplined`): read-only, no token. Omit to read the signed-in account.', schema: { type: 'string' } },
};

/** Query parameters the route refuses to answer without (`rankQuerySchema` in routes/explain.ts). */
const REQUIRED_QUERY = new Set(['/api/audit/rankings|by']);

/** `/api/audit/orders/:orderId/replay` to `/api/audit/orders/{orderId}/replay`; a trailing slash is dropped (except the root). */
export const toOpenApiPath = (p: string): string => {
    const q = p.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
    return q.length > 1 && q.endsWith('/') ? q.slice(0, -1) : q;
};

export function buildOpenApi(): Record<string, unknown> {
    const paths: Record<string, Record<string, unknown>> = {};
    for (const op of OPS) {
        const path = toOpenApiPath(op.p);
        const params: unknown[] = [...path.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
        for (const q of op.query ?? []) params.push({ name: q, in: 'query', required: REQUIRED_QUERY.has(`${op.p}|${q}`), ...QUERY[q] });
        const security = op.auth === 'public' ? [] : op.auth === 'jwt' ? [{ bearerAuth: [] }] : [{ bearerAuth: [] }, ...(op.scope ? [{ apiKey: [op.scope] }] : []), {}];
        const responses: Record<string, unknown> = { '200': { description: 'OK', content: { 'application/json': { schema: { type: 'object' } } } } };
        if (op.auth !== 'public') responses['401'] = { $ref: '#/components/responses/Unauthorized' };
        if (op.auth === 'read' && op.scope) responses['403'] = { $ref: '#/components/responses/Forbidden' };
        if (op.auth === 'read' && op.scope) responses['429'] = { $ref: '#/components/responses/RateLimited' };
        paths[path] = { ...paths[path], [op.m]: {
            operationId: `${op.m}${path.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : ''))}`,
            tags: [op.tag], summary: op.summary, parameters: params, ...(op.body ? { requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } } : {}),
            security, responses,
            ...(op.scope ? { 'x-api-key-scope': op.scope } : {}),
        } };
    }
    return {
        openapi: '3.1.0',
        info: {
            title: 'FillScore API',
            version: '1.0.0',
            summary: 'Execution-quality audits of past crypto trades',
            description: 'FillScore grades how past orders were executed against public market data. It reports findings about the past: it does not predict, signal or advise. Every figure comes from deterministic code. Read routes accept a login token or a personal API key; a key carries scopes (`read:orders`, `read:fills`, `read:score`, `read:reports`), may only use GET and HEAD, and every keyed answer carries `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`.',
            license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
        },
        servers: [{ url: 'https://fillscore-api.onrender.com', description: 'Hosted' }, { url: 'http://localhost:3001', description: 'Local' }],
        tags: [...new Set(OPS.map((o) => o.tag))].map((name) => ({ name })),
        paths,
        components: {
            securitySchemes: {
                bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'A login token from POST /api/auth/login.' },
                apiKey: { type: 'http', scheme: 'bearer', bearerFormat: 'fsk_<8 hex>_<43 characters>', description: 'A personal API key (Settings > API keys), sent as `Authorization: Bearer fsk_...`. The scopes listed on an operation are the ones that allow it.' },
            },
            responses: {
                Unauthorized: { description: 'No valid token or key.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
                Forbidden: { description: 'The key lacks the scope this route needs (`api_key_scope`), or is not allowed this method (`api_key_read_only`).', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
                RateLimited: { description: 'Too many requests; see `Retry-After` and the `X-RateLimit-*` headers.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
            },
            schemas: { Error: { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] } },
        },
    };
}
