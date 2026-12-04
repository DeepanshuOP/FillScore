/**
 * The performance lab's synthetic account (orders of 2026-12-03, B1): about 40,000 orders and 100,000 fills with their measurements, built
 * from a fixed seed, every document marked `dataSource: 'synthetic-demo'`. Pure functions: the CLI (backend/perf/seedPerf.ts) inserts the
 * result into a LOCAL mongod only. Nothing here reads or writes a database.
 *
 * Shape follows the demo build (ml-service/demo_v2/out/<demo>/*.json) so the production read routes treat the account like any other:
 * every 10th order is CANCELED (no fills); the fills are shared evenly over the other orders (the rest after one each goes, one more
 * each, to the first orders in index order: deterministic, no randomness in the counts).
 */
export const PERF_ACCOUNT_ID = '000000000000000000000fa1';
export const PERF_EXCHANGE = 'binance' as const;
const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'] as const;
const PRICE: Record<(typeof SYMBOLS)[number], number> = { BTCUSDT: 42000, ETHUSDT: 2300, SOLUSDT: 100, BNBUSDT: 310 };
const YEAR_START = Date.UTC(2024, 0, 1);
const YEAR_MS = 366 * 24 * 3600 * 1000;

/** A mulberry32 generator: the same seed gives the same numbers on every machine. */
export function prng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Refuse any MongoDB address that is not one local host. A `mongodb+srv` address, a remote or a mixed host list, or a user at a remote host all throw. */
export function assertLocalUri(uri: string | undefined): string {
    const refuse = () => { throw new Error('The performance seed runs on a local MongoDB only (127.0.0.1 or localhost, one host).'); };
    if (!uri) return refuse();
    const m = /^mongodb:\/\/(?:[^@/]*@)?([^/?]+)(?:[/?]|$)/.exec(uri);
    if (!m) return refuse();
    if (/@/.test(uri.split('/')[2] ?? '') && !/^[^@]*@(127\.0\.0\.1|localhost)(:\d+)?$/.test(uri.split('/')[2])) return refuse();
    const hosts = m[1].split(',');
    if (hosts.length !== 1) return refuse();
    const host = hosts[0].replace(/:\d+$/, '');
    if (host !== '127.0.0.1' && host !== 'localhost') return refuse();
    // Options the driver uses to reach another machine although the host reads as local (a SOCKS proxy, a replica set's advertised hosts).
    const query = uri.includes('?') ? uri.slice(uri.indexOf('?') + 1) : '';
    if (/(^|&)(proxyhost|proxyport|proxyusername|proxypassword|replicaset|srvservicename)=/i.test(query)) return refuse();
    return uri;
}

export interface PerfOrder {
    accountId: string; exchange: typeof PERF_EXCHANGE; symbol: string; orderId: string; side: 'BUY' | 'SELL'; type: 'MARKET' | 'LIMIT';
    timeInForce: string; price: number; origQty: number; executedQty: number; cummulativeQuoteQty: number; status: string;
    createdAt: Date; updatedAt: Date; restingMs: number | null; dataSource: 'synthetic-demo';
}
export interface PerfFill {
    userId: string; accountId: string; dataSource: 'synthetic-demo'; exchange: typeof PERF_EXCHANGE; symbol: string; tradeId: string; orderId: string;
    side: 'BUY' | 'SELL'; orderType: 'MARKET' | 'LIMIT'; isMaker: boolean; executionPrice: number; quantity: number; notional: number;
    fee: number; feeAsset: 'USDT'; feeUsd: number; executedAt: Date;
}
export interface PerfMeasurement {
    accountId: string; exchange: typeof PERF_EXCHANGE; symbol: string; orderId: string; version: string; side: number; tradeIds: string[];
    arrivalMs: number; endMs: null; endBasis: string; arrivalMid: number; endMid: null; shortfall: Record<string, unknown>;
    unmeasuredReason: null; marketDataRefs: []; measuredAt: Date;
}
export interface PerfData { orders: PerfOrder[]; fills: PerfFill[]; measurements: PerfMeasurement[] }

export function generatePerfData(o: { orders: number; fills: number; seed?: number }): PerfData {
    const rnd = prng(o.seed ?? 20261203);
    const cancelled = (i: number) => i % 10 === 9;
    const filledCount = Array.from({ length: o.orders }, (_, i) => i).filter((i) => !cancelled(i)).length;
    if (o.fills < filledCount) throw new Error(`fills (${o.fills}) must be at least the number of filled orders (${filledCount}).`);
    const base = Math.floor(o.fills / filledCount), extra = o.fills % filledCount;
    const orders: PerfOrder[] = [], fills: PerfFill[] = [], measurements: PerfMeasurement[] = [];
    let j = 0;   // index among the filled orders
    for (let i = 0; i < o.orders; i++) {
        const symbol = SYMBOLS[Math.floor(rnd() * SYMBOLS.length)];
        const side: 'BUY' | 'SELL' = rnd() < 0.5 ? 'BUY' : 'SELL';
        const type: 'MARKET' | 'LIMIT' = rnd() < 0.5 ? 'MARKET' : 'LIMIT';
        const createdMs = YEAR_START + Math.floor((i / o.orders) * YEAR_MS * 0.999) + Math.floor(rnd() * 1000);   // ordered through the year, never past 2024
        const price = Math.round(PRICE[symbol] * (0.9 + rnd() * 0.2) * 100) / 100;
        const origQty = Math.round((20 + rnd() * 980) / price * 1e6) / 1e6 || 0.000001;
        const orderId = `perf-${i}`;
        const nFills = cancelled(i) ? 0 : base + (j < extra ? 1 : 0);
        if (!cancelled(i)) j++;
        // the fills split the order's quantity into nFills equal parts (the last takes the rounding), one to a few seconds apart
        let left = origQty;
        const tradeIds: string[] = [];
        for (let k = 0; k < nFills; k++) {
            const qty = k === nFills - 1 ? left : Math.round((origQty / nFills) * 1e6) / 1e6;
            left = Math.round((left - qty) * 1e9) / 1e9;
            const execPrice = Math.round(price * (1 + (rnd() - 0.5) * 0.0004) * 100) / 100;
            const notional = Math.round(execPrice * qty * 1e8) / 1e8;
            const isMaker = type === 'LIMIT' && rnd() < 0.8;
            const fee = Math.round(notional * (isMaker ? 0.0008 : 0.001) * 1e8) / 1e8;
            const tradeId = `perf-${i}:${k}`;
            tradeIds.push(tradeId);
            fills.push({ userId: PERF_ACCOUNT_ID, accountId: PERF_ACCOUNT_ID, dataSource: 'synthetic-demo', exchange: PERF_EXCHANGE, symbol, tradeId, orderId, side,
                orderType: type, isMaker, executionPrice: execPrice, quantity: qty, notional, fee, feeAsset: 'USDT', feeUsd: fee,
                executedAt: new Date(createdMs + 1000 * (k + 1) + Math.floor(rnd() * 900)) });
        }
        const executedQty = nFills ? origQty : 0;
        const last = fills.length && nFills ? fills[fills.length - 1].executedAt : new Date(createdMs);
        orders.push({ accountId: PERF_ACCOUNT_ID, exchange: PERF_EXCHANGE, symbol, orderId, side, type, timeInForce: 'GTC', price, origQty, executedQty,
            cummulativeQuoteQty: Math.round(price * executedQty * 1e8) / 1e8, status: nFills ? 'FILLED' : 'CANCELED', createdAt: new Date(createdMs),
            updatedAt: last, restingMs: type === 'LIMIT' && nFills ? 1000 : null, dataSource: 'synthetic-demo' });
        // The measurement: the fields the read routes use (shortfall.totalBps, feesBps, executionBps, opportunityBps, intendedNotional).
        const feesBps = nFills ? 9 + rnd() * 1.5 : 0;
        const executionBps = nFills ? (rnd() - 0.4) * 8 : 0;
        const opportunityBps = nFills ? 0 : rnd() * 20;
        measurements.push({ accountId: PERF_ACCOUNT_ID, exchange: PERF_EXCHANGE, symbol, orderId, version: '1.0.0', side: side === 'BUY' ? 1 : -1, tradeIds,
            arrivalMs: createdMs, endMs: null, endBasis: nFills ? 'filled' : 'cancelled', arrivalMid: price, endMid: null,
            shortfall: { basis: 'order', executionBps, feesBps, opportunityBps, totalBps: executionBps + feesBps + opportunityBps, totalReason: null,
                intendedNotional: Math.round(price * origQty * 1e8) / 1e8, fillRatio: nFills ? 1 : 0, filledQty: executedQty, orderedQty: origQty },
            unmeasuredReason: null, marketDataRefs: [], measuredAt: new Date(YEAR_START + YEAR_MS) });
    }
    return { orders, fills, measurements };
}
