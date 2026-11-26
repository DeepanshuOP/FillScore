/**
 * One request-weight governor for every Binance call this server makes (manual sync, scheduled sync, history
 * backfill, klines): they share one IP, so they must share one budget (fourth order, step 4b).
 *
 * Sources (Binance Spot API docs, read 2026-11-22):
 *  - Limits are per IP, not per API key; every response carries `X-MBX-USED-WEIGHT-(intervalNum)(intervalLetter)`, so
 *    the one-minute count is `X-MBX-USED-WEIGHT-1M` (https://developers.binance.com/docs/binance-spot-api-docs/rest-api/limits).
 *  - "A `Retry-After` header is sent with a 418 or 429 responses and will give the number of seconds required to wait"
 *    (same page; general-api-information). HTTP 429 = a rate limit was broken; HTTP 418 = the IP was auto-banned
 *    for continuing to send requests; "IP bans ... scale in duration for repeat offenders, from 2 minutes to 3 days".
 *  - The documented REQUEST_WEIGHT limit is 6000 per minute (exchangeInfo `rateLimits` example); the live value is read
 *    from exchangeInfo by the history sync and set with `setLimit`.
 *  - Not stated in the docs: whether the header count includes the request just made, and whether the minute is aligned or
 *    rolling. The governor therefore (a) keeps its own count of what it sent and uses the larger of that and the header,
 *    and (b) stops at 50% of the limit: if the window rolls, two adjacent windows can both count and still total at most
 *    100% of the limit.
 *
 * How it works: `acquire(weight)` reserves weight before a request (FIFO, so concurrent syncs queue instead of racing);
 * `record(weight, response)` settles it from the response. A request that would pass the budget waits until the end of the
 * one-minute window plus one second. A 429 pauses every caller for `Retry-After` (5 s if absent, at most 60 s). A 418 refuses
 * every caller with BinanceBanError for `Retry-After` (120 s, the documented minimum, if absent): nothing is queued
 * through a ban, and requests already waiting are refused too. In memory, per process (ARCHITECTURE.md §7).
 */

export const DEFAULT_WEIGHT_LIMIT_1M = 6000;
export const WEIGHT_BUDGET_FRACTION = 0.5;
const WINDOW_MS = 60_000;
const WINDOW_MARGIN_MS = 1_000;
const DEFAULT_429_MS = 5_000;
const MAX_429_MS = 60_000;
const DEFAULT_BAN_MS = 120_000;

export class BinanceBanError extends Error {
    constructor(public retryAfterMs: number) {
        super(`Binance has banned this IP; no request is sent for another ${Math.ceil(retryAfterMs / 1000)} s`);
        this.name = 'BinanceBanError';
    }
}

type HeaderBag = { get(name: string): string | null } | Record<string, unknown> | undefined;
export interface SettledResponse { status: number; headers?: HeaderBag }

function header(h: HeaderBag, name: string): string | null {
    if (!h) return null;
    if (typeof (h as { get?: unknown }).get === 'function') return (h as { get(n: string): string | null }).get(name);
    const bag = h as Record<string, unknown>;
    const key = Object.keys(bag).find((k) => k.toLowerCase() === name);
    const v = key === undefined ? undefined : bag[key];
    return v === undefined || v === null ? null : String(v);
}

function seconds(h: HeaderBag): number | null {
    const n = Number(header(h, 'retry-after'));
    return Number.isFinite(n) && n > 0 ? n * 1000 : null;
}

/** One 418/429 as it is stored (design v5 step 8): epoch ms for `until` and `at`. */
export interface PauseRecord { status: 418 | 429; retryAfterS: number | null; until: number; at: number; renewals?: number }
/** Where a governor keeps its last pause so a restarted process does not send while Binance still holds it. `save` is best effort. */
export interface PauseStore { save(rec: PauseRecord): Promise<void>; load(): Promise<PauseRecord | null> }

export interface GovernorOptions {
    limit?: number;
    fraction?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    /** The host this governor guards (for logs). */
    host?: string;
    store?: PauseStore;
}

export class BinanceGovernor {
    private limit: number;
    private fraction: number;
    private now: () => number;
    private sleep: (ms: number) => Promise<void>;
    private used = 0;
    private reserved = 0;
    private windowStart: number | null = null;
    private pausedUntil = 0;
    private bannedUntil = 0;
    /** The last 418 or 429 received, with its Retry-After in seconds as received (null when the header was absent). */
    private lastBlock: { status: 418 | 429; retryAfterS: number | null } | null = null;
    private tail: Promise<unknown> = Promise.resolve();
    private releaseWaiters: Array<() => void> = [];

    private host: string;
    private store: PauseStore | null;
    /** The stored pause this process restored at start (null when none was active). */
    private stored: { until: string; renewals: number } | null = null;
    /** Settled once `restore` has read the store; every reservation waits for it, so nothing is sent before a stored ban is known. */
    private ready: Promise<void> = Promise.resolve();

    constructor(opts: GovernorOptions = {}) {
        this.limit = opts.limit ?? DEFAULT_WEIGHT_LIMIT_1M;
        this.fraction = opts.fraction ?? WEIGHT_BUDGET_FRACTION;
        this.now = opts.now ?? Date.now;
        this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
        this.host = opts.host ?? 'binance';
        this.store = opts.store ?? null;
    }

    /** Attach the store after construction (the two process-wide governors are created at import time). */
    attachStore(host: string, store: PauseStore): void { this.host = host; this.store = store; }

    /**
     * Read the stored pause and, while its until-time is in the future, hold it as this process's own (a 418 refuses callers, a 429
     * pauses them). An expired record, none, or a failing store restores nothing. Reservations wait for this to finish.
     */
    restore(): Promise<void> {
        const store = this.store;
        if (!store) return Promise.resolve();
        this.ready = (async () => {
            try {
                const rec = await store.load();
                if (!rec || rec.until <= this.now()) return;
                if (rec.status === 418) this.bannedUntil = Math.max(this.bannedUntil, rec.until);
                else this.pausedUntil = Math.max(this.pausedUntil, rec.until);
                this.lastBlock = { status: rec.status, retryAfterS: rec.retryAfterS };
                this.stored = { until: new Date(rec.until).toISOString(), renewals: rec.renewals ?? 0 };
                console.warn(`[binance] ${this.host}: a stored ${rec.status} holds until ${this.stored.until}; nothing is sent before then`);
            } catch (e) {
                console.error(`[binance] ${this.host}: the stored pause could not be read (${e instanceof Error ? e.message : 'error'}); starting without it`);
            }
        })();
        return this.ready;
    }

    private persist(rec: PauseRecord): void {
        if (!this.store) return;
        void this.store.save(rec).catch((e) => console.error(`[binance] ${this.host}: the pause could not be stored (${e instanceof Error ? e.message : 'error'})`));
    }

    get budget(): number {
        return this.limit * this.fraction;
    }

    setLimit(limit: number): void {
        if (Number.isFinite(limit) && limit > 0) this.limit = limit;
    }

    snapshot() {
        const t = this.now();
        return {
            used: this.used,
            reserved: this.reserved,
            budget: this.budget,
            bannedForMs: Math.max(0, this.bannedUntil - t),
            pausedForMs: Math.max(0, this.pausedUntil - t),
            lastBlock: this.lastBlock ? { ...this.lastBlock } : null,
            /** the pause restored from the store at start, while it still holds; null otherwise */
            stored: this.stored && new Date(this.stored.until).getTime() > t ? { ...this.stored } : null,
        };
    }

    /** Serve a 429 pause inside the queue: every caller behind this one waits too. The pause is cleared only after it was
     *  slept and only if nobody extended it meanwhile (so a constant test clock cannot loop). */
    private async servePause(): Promise<boolean> {
        const t = this.now();
        if (t >= this.pausedUntil) return false;
        const until = this.pausedUntil;
        await this.sleep(until - t);
        if (this.pausedUntil === until) this.pausedUntil = 0;
        return true;
    }

    /** Wait out a recorded 429 pause (in the FIFO, behind earlier waiters, ahead of later ones). */
    waitIfPaused(): Promise<void> {
        const mine = this.tail.then(() => this.servePause().then(() => undefined));
        this.tail = mine.catch(() => undefined);
        return mine;
    }

    acquire(weight: number): Promise<void> {
        const mine = this.tail.then(() => this.reserve(weight));
        this.tail = mine.catch(() => undefined);   // a refusal does not stop the queue behind it
        return mine;
    }

    private notifyRelease(): void {
        const waiters = this.releaseWaiters.splice(0);
        for (const w of waiters) w();
    }

    private async reserve(weight: number): Promise<void> {
        await this.ready;
        for (;;) {
            if (await this.servePause()) continue;       // after this await nothing suspends until the reservation is made
            const t = this.now();
            if (t < this.bannedUntil) throw new BinanceBanError(this.bannedUntil - t);
            if (this.windowStart === null || t >= this.windowStart + WINDOW_MS) {
                this.used = 0;
                this.windowStart = t;
            }
            const counted = this.used + this.reserved;
            if (counted + weight <= this.budget || counted === 0) {
                this.reserved += weight;
                return;
            }
            if (this.used + weight <= this.budget) {
                // only requests in flight stand in the way: wait for one of them to be settled
                await new Promise<void>((resolve) => this.releaseWaiters.push(resolve));
                continue;
            }
            // the window's budget is spent: wait out the minute, then count from zero
            await this.sleep(Math.max(WINDOW_MARGIN_MS, this.windowStart + WINDOW_MS - t + WINDOW_MARGIN_MS));
            this.used = 0;
            this.windowStart = this.now();
        }
    }

    /** Settle a reservation from the response (any status). */
    record(weight: number, res: SettledResponse): void {
        this.reserved = Math.max(0, this.reserved - weight);
        this.settle(weight, res);
    }

    /** Record a response to a request that held no reservation (the reachability probe): its weight, and a 418 or 429
     *  pauses every caller exactly as `record` does. In-flight reservations are untouched. */
    observe(weight: number, res: SettledResponse): void {
        this.settle(weight, res);
    }

    private settle(weight: number, res: SettledResponse): void {
        const headerUsed = Number(header(res.headers, 'x-mbx-used-weight-1m'));
        this.used = Math.max(this.used + weight, Number.isFinite(headerUsed) && headerUsed > 0 ? headerUsed : 0);
        const t = this.now();
        if (res.status === 418 || res.status === 429) {
            const received = seconds(res.headers);
            this.lastBlock = { status: res.status, retryAfterS: received === null ? null : received / 1000 };
        }
        if (res.status === 418) {
            this.bannedUntil = Math.max(this.bannedUntil, t + (seconds(res.headers) ?? DEFAULT_BAN_MS));
            this.persist({ status: 418, retryAfterS: this.lastBlock?.retryAfterS ?? null, until: this.bannedUntil, at: t });
        } else if (res.status === 429) {
            this.pausedUntil = Math.max(this.pausedUntil, t + Math.min(seconds(res.headers) ?? DEFAULT_429_MS, MAX_429_MS));
            this.persist({ status: 429, retryAfterS: this.lastBlock?.retryAfterS ?? null, until: this.pausedUntil, at: t });
        }
        this.notifyRelease();
    }

    /** Free a reservation for a request that was never sent (nothing is counted). */
    cancel(weight: number): void {
        this.reserved = Math.max(0, this.reserved - weight);
        this.notifyRelease();
    }

    /** Settle a reservation for a request that got no response: its weight may have been counted, so it is added. */
    release(weight: number): void {
        this.reserved = Math.max(0, this.reserved - weight);
        this.used += weight;
        this.notifyRelease();
    }

    /** acquire, call, record. A thrown error that carries a `response` (axios) is recorded from that response. */
    async run<T extends SettledResponse>(weight: number, call: () => Promise<T>): Promise<T> {
        await this.acquire(weight);
        try {
            const res = await call();
            this.record(weight, res);
            return res;
        } catch (e) {
            const response = (e as { response?: SettledResponse } | null)?.response;
            if (response) this.record(weight, response);
            else this.release(weight);
            throw e;
        }
    }
}

/** The governor every api.binance.com call in this process goes through (signed account calls). */
export const binanceGovernor = new BinanceGovernor();

/**
 * The governor for public market data on data-api.binance.vision (klines, exchangeInfo, the reachability probe). Design v5
 * step 0 (2026-11-23): Binance lists those endpoints on that host (faqs/market_data_only.md, read 2026-11-23). The docs do not
 * say whether it shares api.binance.com's IP limits, so it gets its own budget and its own 418/429 pause: a ban answered by
 * one host pauses only that host's callers.
 */
export const binanceDataGovernor = new BinanceGovernor();
