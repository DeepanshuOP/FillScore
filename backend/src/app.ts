import express, { Application } from 'express';
import cookieParser from 'cookie-parser';
import { performance } from 'perf_hooks';
import passport from './config/passport';
import { setupSecurity, auditReadLimiter, availabilityLimiter } from './middleware/security';
import { errorHandler } from './middleware/errorHandler';
import { requestLog } from './observability/requestLog';
import { connectRouter } from './routes/connect';
import { auditRouter } from './routes/audit';
import { explainRouter } from './routes/explain';
import { evidenceRouter } from './routes/evidence';
import { analyticsRouter } from './routes/analytics';
import { attributionRouter } from './routes/attribution';
import { authRouter } from './routes/auth';
import { onboardingRouter } from './routes/onboarding';
import { jobsRouter } from './routes/jobs';
import { webhooksRouter } from './routes/webhooks';
import { preflightRouter } from './routes/preflight';
import { healthRouter } from './routes/health';
import { accountRouter } from './routes/account';
import { apiKeysRouter } from './routes/apiKeys';
import { viewsRouter } from './routes/views';
import { billingRouter, billingWebhook } from './routes/billing';
import { resolveTrustProxyHops } from './utils/trustProxy';
import { checkSampleRouter } from './routes/checkSample';
import { openapiRouter } from './openapi/router';

export function createApp(): Application {
    const app = express();

    // Configure trust proxy BEFORE mounting security middleware so express-rate-limit
    // can correctly resolve client IPs from X-Forwarded-For behind a reverse proxy (Caddy in production).
    // We set 'trust proxy' to 1 (trusting only the FIRST proxy hop) rather than true.
    // Setting 'true' trusts every hop in X-Forwarded-For, which would allow an attacker
    // to spoof an arbitrary IP header and completely evade rate limits. Caddy sits exactly 1 hop ahead.
    // The hop count comes from resolveTrustProxyHops: 1 behind Caddy, 2 behind Vercel then Render.
    const trustedHops = resolveTrustProxyHops(process.env);
    if (trustedHops > 0) {
        app.set('trust proxy', trustedHops);
    }

    // Stripe's webhook needs the RAW body (the signature is over it), so it is mounted before the global 10 kb JSON parser inside setupSecurity.
    // It has its own 64 kb limit and rate limit and answers 404 without reading anything while billing is off (the default).
    app.post('/api/billing/webhook', ...billingWebhook);

    setupSecurity(app);
    app.use(cookieParser());
    app.use(passport.initialize());

    app.use(requestLog); // request id + one JSON log line per request (account id hashed)

    app.use(healthRouter);

    app.use('/api/connect', connectRouter);
    // Every audit route lives at exactly one path, so one limiter covers them all.
    app.use('/api/audit', auditReadLimiter, auditRouter);
    app.use('/api/audit', auditReadLimiter, explainRouter);   // M4: exception queue, order replay, rankings, venue comparison
    app.use('/api/evidence', auditReadLimiter, evidenceRouter);   // M5: signed evidence packs, public key, verify
    app.use('/api/analytics', analyticsRouter);                    // M5: daily counters of product actions, no identifiers
    app.use('/api/attribution', attributionRouter);
    app.use('/api/auth', authRouter);
    app.use('/api/onboarding', onboardingRouter);
    app.use('/api/webhooks', webhooksRouter);                      // C2 (2026-12-05): endpoints, test event, delivery log (login token only)
    app.use('/api/jobs', jobsRouter);                             // C1 (2026-12-05): queue a review, read a job, follow its events (SSE)
    app.use('/api/account', accountRouter);
    app.use('/api/keys', apiKeysRouter);                           // item 15: personal API keys for the MCP server
    app.use('/api/views', viewsRouter);                            // server features 2: saved views of Orders and Fills, owner-scoped
    app.use('/api/billing', billingRouter);                        // M9: checkout (404 while BILLING_ENABLED is not "true")
    app.use('/api/check', checkSampleRouter);                      // A5: the committed sample broker file through the CSV check (3 an hour per IP, 200 a day)
    app.use('/api/preflight', availabilityLimiter, preflightRouter);
    app.use('/api', openapiRouter);                                // C1: the OpenAPI 3.1 description

    app.use(errorHandler);

    return app;
}
