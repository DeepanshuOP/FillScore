import dotenv from 'dotenv';
dotenv.config();

export interface Env {
    MONGODB_URI: string;
    PORT: string;
    /** Not required (security review M9): no service code uses them; only the local script test-ingestion.ts reads them. */
    BINANCE_API_KEY?: string;
    BINANCE_API_SECRET?: string;
    ENCRYPTION_KEY: string;
    JWT_ACCESS_SECRET: string;
    JWT_REFRESH_SECRET: string;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;
    GITHUB_CLIENT_ID: string;
    GITHUB_CLIENT_SECRET: string;
    BACKEND_URL: string;
    FRONTEND_URL: string;
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
    ALLOWED_ORIGINS?: string;
}

export function parseAllowedOrigins(originsStr?: string): string[] {
    if (!originsStr || originsStr.trim() === '') {
        return ['http://localhost:3000'];
    }
    const origins = originsStr
        .split(',')
        .map(o => o.trim())
        .filter(o => o.length > 0);
    return Array.from(new Set(origins));
}

const DEPLOY_MARKERS = ['RENDER', 'RENDER_SERVICE_ID', 'FILLSCORE_DEPLOY'];

/** A JWT secret shorter than this is reported at boot (the key name and its length, never the value). */
export const JWT_SECRET_MIN_LEN = 32;

/**
 * Item 20 (enabled 2026-11-19). A deployed or production process whose JWT secret is shorter than
 * JWT_SECRET_MIN_LEN does not boot. Both secrets on fillscore-api are 64 characters (checked by Deepanshu's export).
 * A test process (NODE_ENV=test) is never refused.
 */
export const REFUSE_SHORT_JWT_SECRET = true;

export interface LoadEnvOptions {
    /** Overrides REFUSE_SHORT_JWT_SECRET (tests only). */
    refuseShortJwtSecret?: boolean;
}

export function loadEnv(warn: (message: string) => void = console.warn, options: LoadEnvOptions = {}): Readonly<Env> {
    const refuseShort = options.refuseShortJwtSecret ?? REFUSE_SHORT_JWT_SECRET;
    const requiredVars = [
        'MONGODB_URI',
        'PORT',
        'ENCRYPTION_KEY',
        'JWT_ACCESS_SECRET',
        'JWT_REFRESH_SECRET',
        'GOOGLE_CLIENT_ID',
        'GOOGLE_CLIENT_SECRET',
        'GITHUB_CLIENT_ID',
        'GITHUB_CLIENT_SECRET'
    ];
    if (process.env.NODE_ENV === 'production') {
        requiredVars.push('BACKEND_URL', 'FRONTEND_URL');
    }
    const missingVars: string[] = [];

    for (const varName of requiredVars) {
        const val = process.env[varName];
        if (!val || val.trim() === '') {
            missingVars.push(varName);
        }
    }

    if (missingVars.length > 0) {
        throw new Error(`Missing or empty required environment variables: ${missingVars.join(', ')}`);
    }

    // F-27: AES-256-GCM needs a 32-byte key, supplied as 64 hex characters. Never echo the value.
    if (!/^[0-9a-fA-F]{64}$/.test(process.env.ENCRYPTION_KEY as string)) {
        throw new Error('ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
    }

    // Key rotation: the old key may stay as ENCRYPTION_KEY_PREVIOUS while stored credentials are written again under the new one.
    // Validated the same way, and never echoed. Empty or unset means no rotation is in progress.
    const previousKey = (process.env.ENCRYPTION_KEY_PREVIOUS ?? '').trim();
    if (previousKey) {
        if (!/^[0-9a-fA-F]{64}$/.test(previousKey)) throw new Error('ENCRYPTION_KEY_PREVIOUS must be 64 hex characters (32 bytes)');
        if (previousKey.toLowerCase() === (process.env.ENCRYPTION_KEY as string).toLowerCase()) throw new Error('ENCRYPTION_KEY_PREVIOUS must differ from ENCRYPTION_KEY');
    }

    // F-17: a deployed process must run with NODE_ENV=production (secure cookies, no debug output).
    // Render sets RENDER / RENDER_SERVICE_ID; the backend Docker image sets FILLSCORE_DEPLOY=1.
    const deployMarker = DEPLOY_MARKERS.find(name => (process.env[name] || '').trim() !== '');
    if (deployMarker && process.env.NODE_ENV !== 'production') {
        throw new Error(`NODE_ENV must be "production" in a deployed environment (${deployMarker} is set)`);
    }

    // A short secret lets anyone forge a login token. Reported, not refused, so that a deploy with an older, shorter secret does not stop;
    // the secrets of a real deployment should be 32 or more random characters (docs/PROGRESS.md, waiting item 20).
    for (const name of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
        const len = (process.env[name] as string).length;
        if (len < JWT_SECRET_MIN_LEN && refuseShort && (deployMarker || process.env.NODE_ENV === 'production')) {
            throw new Error(`${name} is only ${len} characters; at least ${JWT_SECRET_MIN_LEN} are required in a deployed environment`);
        }
        if (len < JWT_SECRET_MIN_LEN) warn(`[config] ${name} is only ${len} characters; use at least ${JWT_SECRET_MIN_LEN} random characters`);
    }

    const config: Env = {
        MONGODB_URI: process.env.MONGODB_URI as string,
        PORT: process.env.PORT as string,
        BINANCE_API_KEY: process.env.BINANCE_API_KEY,
        BINANCE_API_SECRET: process.env.BINANCE_API_SECRET,
        ENCRYPTION_KEY: process.env.ENCRYPTION_KEY as string,
        JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET as string,
        JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET as string,
        GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID as string,
        GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET as string,
        GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID as string,
        GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET as string,
        BACKEND_URL: process.env.BACKEND_URL || 'http://localhost:3001',
        FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3000',
        RESEND_API_KEY: process.env.RESEND_API_KEY,
        EMAIL_FROM: process.env.EMAIL_FROM || 'onboarding@resend.dev',
        ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || `${process.env.FRONTEND_URL || 'http://localhost:3000'},http://localhost:3000`,
    };

    return Object.freeze(config);
}

// Export a singleton for existing consumers
export const env = loadEnv();
