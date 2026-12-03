import express, { Application } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env, parseAllowedOrigins } from '../config/env';

// Reads power the dashboard (five calls per page load), so they get a generous ceiling.
export const AUDIT_READ_MAX_DEFAULT = 300;

// The ceiling is 300 unless AUDIT_READ_LIMIT_MAX holds a positive whole number of at most six digits. Only the e2e backend sets it
// (one IP sends over 300 reads in a run); production leaves it unset. Anything else falls back to 300, so a bad value never removes the limit.
export function resolveAuditReadMax(vars: Record<string, string | undefined>): number {
    const raw = vars.AUDIT_READ_LIMIT_MAX?.trim();
    if (raw !== undefined && /^[1-9][0-9]{0,5}$/.test(raw)) return parseInt(raw, 10);
    return AUDIT_READ_MAX_DEFAULT;
}

export function createAuditReadLimiter(vars: Record<string, string | undefined> = process.env) {
    return rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: resolveAuditReadMax(vars),
        message: { error: 'Too many requests', code: 'RATE_LIMIT' }
    });
}

export const auditReadLimiter = createAuditReadLimiter();

// POST /run ingests from exchanges and rescoring is expensive, so it stays tight.
export const auditRunLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10,
    message: { error: 'Too many audit runs, please try again later.', code: 'RATE_LIMIT' }
});

export const AUTH_MAX_DEFAULT = 15;

// The ceiling is 15 unless AUTH_LIMIT_MAX holds a positive whole number of at most six digits. Only the e2e backend sets it (one IP signs up
// and logs in more than 15 times in a full run); production leaves it unset. Anything else falls back to 15, so a bad value never removes the limit.
export function resolveAuthMax(vars: Record<string, string | undefined>): number {
    const raw = vars.AUTH_LIMIT_MAX?.trim();
    if (raw !== undefined && /^[1-9][0-9]{0,5}$/.test(raw)) return parseInt(raw, 10);
    return AUTH_MAX_DEFAULT;
}

export function createAuthLimiter(vars: Record<string, string | undefined> = process.env) {
    return rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: resolveAuthMax(vars),
        message: { error: 'Too many auth requests, please try again later.', code: 'RATE_LIMIT' }
    });
}

export const authLimiter = createAuthLimiter();

export const availabilityLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20,
    message: { error: 'Too many availability checks, please try again later.', code: 'RATE_LIMIT' }
});

export function setupSecurity(app: Application) {
    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                connectSrc: ["'self'", "api.binance.com", "api.bybit.com"],
            }
        }
    }));

    app.use(cors({
        origin: parseAllowedOrigins(env.ALLOWED_ORIGINS),
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization']
    }));

    app.use(express.json({ limit: '10kb' }));

    app.use(createGlobalLimiter());
}

export const GLOBAL_MAX_DEFAULT = 600;

// The ceiling is 600 unless GLOBAL_LIMIT_MAX holds a positive whole number of at most six digits. Only the e2e backend sets it (one IP sends
// every request of a full run); production leaves it unset. Anything else falls back to 600, so a bad value never removes the limit.
export function resolveGlobalMax(vars: Record<string, string | undefined>): number {
    const raw = vars.GLOBAL_LIMIT_MAX?.trim();
    if (raw !== undefined && /^[1-9][0-9]{0,5}$/.test(raw)) return parseInt(raw, 10);
    return GLOBAL_MAX_DEFAULT;
}

export function createGlobalLimiter(vars: Record<string, string | undefined> = process.env) {
    return rateLimit({
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: resolveGlobalMax(vars),
        message: { error: 'Too many requests', code: 'RATE_LIMIT' }
    });
}
