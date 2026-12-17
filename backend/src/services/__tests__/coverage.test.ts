import { describe, it, expect } from 'vitest';
import { buildCoverage, coverageLines, COVERAGE_MIN_FILLS, type CoverageGroup } from '../coverage';
import { findAdviceTerms } from '../../constants/adviceTerms';

// F10 (docs/product/FEATURE_PLAN.md section 3): what a report covers and what it does not. Counts only, never estimates.
//
// Hand-built fixture, 31 fills in six groups:
//   binance BTCUSDT  measured                                          22   2024-02-01 00:00:00 .. 00:21:00
//   binance ETHUSDT  unmeasured, "no fresh print within 5000 ms ..."    3   2024-02-02 10:00 .. 10:02
//   binance ETHUSDT  unmeasured, "another stored reason"                1   2024-02-02 11:00
//   binance SOLUSDT  no measurement record yet                          2   2024-02-03 12:00 .. 12:01
//   bybit   BTCUSDT  (stored venue reason)                              2   2024-02-10 08:00 .. 08:01
//   okx     BNBUSDT  no measurement record                              1   2024-03-05 09:30:15.250
// By hand:
//   imported            22 + 3 + 1 + 2 + 2 + 1 = 31
//   on measured venues  22 + 3 + 1 + 2         = 28   (Binance only)
//   measured 22; not measured 3 + 1 = 4; awaiting 2; 22 + 4 + 2 = 28
//   share               22 / 28 = 0.785714...  -> 78.6 per cent
//   window              first 2024-02-01T00:00:00.000Z, last 2024-03-05T09:30:15.250Z
const NO_PRINT = 'no fresh print within 5000 ms before the fill';
const g = (exchange: string, symbol: string, state: CoverageGroup['state'], reason: string | null, fills: number, first: string, last: string): CoverageGroup =>
    ({ exchange, symbol, state, reason, fills, first: new Date(first), last: new Date(last) });
const GROUPS: CoverageGroup[] = [
    g('okx', 'BNBUSDT', 'awaiting', null, 1, '2024-03-05T09:30:15.250Z', '2024-03-05T09:30:15.250Z'),
    g('binance', 'ETHUSDT', 'unmeasured', 'another stored reason', 1, '2024-02-02T11:00:00Z', '2024-02-02T11:00:00Z'),
    g('binance', 'BTCUSDT', 'measured', null, 22, '2024-02-01T00:00:00Z', '2024-02-01T00:21:00Z'),
    g('bybit', 'BTCUSDT', 'unmeasured', 'no public prints for this venue in this measurement version', 2, '2024-02-10T08:00:00Z', '2024-02-10T08:01:00Z'),
    g('binance', 'SOLUSDT', 'awaiting', null, 2, '2024-02-03T12:00:00Z', '2024-02-03T12:01:00Z'),
    g('binance', 'ETHUSDT', 'unmeasured', NO_PRINT, 3, '2024-02-02T10:00:00Z', '2024-02-02T10:02:00Z'),
];
const REAL = { demo: false, connections: [] as { exchange: string; lookbackDays?: number | null }[] };
const measuredGroup = (n: number) => [g('binance', 'BTCUSDT', 'measured', null, n, '2024-02-01T00:00:00Z', '2024-02-01T01:00:00Z')];

describe('buildCoverage: counts against the hand-built fixture', () => {
    const c = buildCoverage(GROUPS, REAL);

    it('counts every stored fill, of every venue', () => {
        expect(c.fillsImported).toBe(31);
    });
    it('gives the first and last UTC time over all venues', () => {
        expect(c.window).toEqual({ first: '2024-02-01T00:00:00.000Z', last: '2024-03-05T09:30:15.250Z' });
    });
    it('lists each symbol once, sorted', () => {
        expect(c.symbols).toEqual(['BNBUSDT', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT']);
    });
    it('shows Bybit and OKX as "stored, not measured", with their fill counts', () => {
        expect(c.venues).toEqual([
            { exchange: 'binance', fills: 28, status: 'measured against public trades' },
            { exchange: 'bybit', fills: 2, status: 'stored, not measured' },
            { exchange: 'okx', fills: 1, status: 'stored, not measured' },
        ]);
    });
    it('counts measured fills, fills not measured by stored reason, and fills awaiting measurement, on measured venues only', () => {
        expect(c.measurement.fillsOnMeasuredVenues).toBe(28);
        expect(c.measurement.measured).toBe(22);
        expect(c.measurement.notMeasured).toEqual([{ reason: NO_PRINT, fills: 3 }, { reason: 'another stored reason', fills: 1 }]);
        expect(c.measurement.awaiting).toBe(2);
    });
    it('serves the measured share to one decimal, computed here and not in a browser', () => {
        expect(c.measurement.state).toBe('measured');
        expect(c.measurement.measuredSharePct).toBe(78.6);
        expect(c.measurement.note).toBe('22 of 28 fills on measured venues were measured against public trades.');
    });
    it('states the provenance', () => {
        expect(c.dataSource).toBe('real-user');
    });
    it('orders reasons with equal counts by their text, so the answer is stable', () => {
        const two = [g('binance', 'BTCUSDT', 'unmeasured', 'b reason', 2, '2024-02-01T00:00:00Z', '2024-02-01T00:01:00Z'),
            g('binance', 'BTCUSDT', 'unmeasured', 'a reason', 2, '2024-02-01T00:00:00Z', '2024-02-01T00:01:00Z')];
        expect(buildCoverage(two, REAL).measurement.notMeasured.map((r) => r.reason)).toEqual(['a reason', 'b reason']);
    });
    it('adds up one reason that is stored under two symbols', () => {
        const two = [g('binance', 'BTCUSDT', 'unmeasured', NO_PRINT, 2, '2024-02-01T00:00:00Z', '2024-02-01T00:01:00Z'),
            g('binance', 'ETHUSDT', 'unmeasured', NO_PRINT, 5, '2024-02-01T00:00:00Z', '2024-02-01T00:01:00Z')];
        expect(buildCoverage(two, REAL).measurement.notMeasured).toEqual([{ reason: NO_PRINT, fills: 7 }]);
    });
});

describe('buildCoverage: the minimum sample', () => {
    it('is the 20 measured fills that scoring v2 requires', () => {
        expect(COVERAGE_MIN_FILLS).toBe(20);
    });
    it('19 measured fills: insufficient data, and no share is served', () => {
        const c = buildCoverage(measuredGroup(19), REAL);
        expect(c.measurement).toMatchObject({ state: 'insufficient', measured: 19, measuredSharePct: null, minimumFills: 20,
            note: 'Insufficient data: 19 fills were measured; the minimum sample is 20.' });
    });
    it('1 measured fill reads in the singular', () => {
        expect(buildCoverage(measuredGroup(1), REAL).measurement.note).toBe('Insufficient data: 1 fill was measured; the minimum sample is 20.');
    });
    it('20 measured fills: the share is served', () => {
        const c = buildCoverage(measuredGroup(20), REAL);
        expect(c.measurement).toMatchObject({ state: 'measured', measured: 20, measuredSharePct: 100 });
    });
    it('many stored fills with few measured is still insufficient: the sample is the measured fills', () => {
        const groups = [...measuredGroup(5), g('binance', 'BTCUSDT', 'awaiting', null, 500, '2024-02-01T00:00:00Z', '2024-02-02T00:00:00Z')];
        expect(buildCoverage(groups, REAL).measurement).toMatchObject({ state: 'insufficient', measured: 5, awaiting: 500, measuredSharePct: null });
    });
});

describe('buildCoverage: nothing to measure', () => {
    it('an account with no stored fills says so and has no window', () => {
        const c = buildCoverage([], REAL);
        expect(c).toMatchObject({ fillsImported: 0, window: null, symbols: [], venues: [] });
        expect(c.measurement).toMatchObject({ state: 'insufficient', measured: 0, awaiting: 0, measuredSharePct: null, note: 'Insufficient data: no fills are stored for this account.' });
    });
    it('an account with fills only from venues that are not measured is not computed, not 0 per cent', () => {
        const c = buildCoverage([g('okx', 'BTCUSDT', 'awaiting', null, 40, '2024-02-01T00:00:00Z', '2024-02-02T00:00:00Z')], REAL);
        expect(c.measurement).toMatchObject({ state: 'not-computed', measuredSharePct: null, note: 'Not computed for this data: every stored fill is from a venue that is not measured.' });
    });
    it('a demo account serves no per-fill measurement counts: its fills were measured in an offline build', () => {
        const c = buildCoverage([g('binance', 'BTCUSDT', 'awaiting', null, 607, '2024-01-01T00:00:00Z', '2024-01-31T00:00:00Z')], { demo: true, connections: [] });
        expect(c.dataSource).toBe('synthetic-demo');
        expect(c.fillsImported).toBe(607);
        expect(c.measurement).toEqual({ state: 'not-computed', minimumFills: 20, fillsOnMeasuredVenues: 607, measured: null, awaiting: null, notMeasured: [], measuredSharePct: null,
            note: 'Not computed for this data: the demo fills were measured in an offline build, and no per-fill measurement is stored.' });
        expect(c.historyLimits).toEqual([]);
        // Review of Part A (2026-12-17, finding 1): the venue line must not say "measured against public trades" beside a note that says
        // no per-fill measurement is stored.
        expect(c.venues).toEqual([{ exchange: 'binance', fills: 607, status: 'demo fills, measured in an offline build' }]);
    });
});

describe('buildCoverage: exchange history limits that applied', () => {
    const limits = (connections: { exchange: string; lookbackDays?: number | null }[], groups = GROUPS) => buildCoverage(groups, { demo: false, connections }).historyLimits;

    it('Binance states the lookback stored with the connection', () => {
        expect(limits([{ exchange: 'binance', lookbackDays: 90 }]).find((l) => l.exchange === 'binance')).toEqual({ exchange: 'binance',
            text: 'Binance answers fill history per symbol, in windows of at most 24 hours. The lookback chosen for this connection is the last 90 days.',
            source: 'https://developers.binance.com/docs/binance-spot-api-docs/rest-api/account-endpoints' });
    });
    it('Binance with a lookback of 3650 or more means all available history', () => {
        expect(limits([{ exchange: 'binance', lookbackDays: 3650 }])[0].text).toContain('The lookback chosen for this connection is all available history.');
    });
    it('a connection with no stored lookback uses the default of 365 days', () => {
        expect(limits([{ exchange: 'binance' }])[0].text).toContain('the last 365 days');
    });
    it('Bybit is capped at 30 days a sync whatever was chosen, and at less when less was chosen', () => {
        expect(limits([{ exchange: 'bybit', lookbackDays: 365 }]).find((l) => l.exchange === 'bybit')).toEqual({ exchange: 'bybit',
            text: 'Bybit answers fill history in windows of at most 7 days per query. A sync reads at most the last 30 days of Bybit fills, for BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT.',
            source: 'https://bybit-exchange.github.io/docs/v5/order/execution' });
        expect(limits([{ exchange: 'bybit', lookbackDays: 10 }]).find((l) => l.exchange === 'bybit')!.text).toContain('at most the last 10 days');
    });
    it('OKX states its three months and the same cap', () => {
        expect(limits([{ exchange: 'okx' }]).find((l) => l.exchange === 'okx')).toEqual({ exchange: 'okx',
            text: 'OKX answers fill history for the last 3 months. A sync reads at most the last 30 days of OKX fills, for BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT.',
            source: 'https://app.okx.com/docs-v5/en/' });
    });
    it('a venue with stored fills and no connection any more still states its limit, and says the lookback is not known', () => {
        expect(limits([], measuredGroup(20))).toEqual([{ exchange: 'binance',
            text: 'Binance answers fill history per symbol, in windows of at most 24 hours. No Binance connection is stored now, so the lookback that applied is not known.',
            source: 'https://developers.binance.com/docs/binance-spot-api-docs/rest-api/account-endpoints' }]);
    });
    it('lists venues once, sorted', () => {
        expect(limits([{ exchange: 'okx' }, { exchange: 'binance', lookbackDays: 30 }]).map((l) => l.exchange)).toEqual(['binance', 'bybit', 'okx']);
    });
});

describe('coverageLines: the text of the report section', () => {
    it('prints the served counts, in order', () => {
        expect(coverageLines(buildCoverage(GROUPS, { demo: false, connections: [{ exchange: 'binance', lookbackDays: 90 }] }))).toEqual([
            'Fills imported: 31',
            'Window: 2024-02-01 00:00 UTC to 2024-03-05 09:30 UTC',
            'Symbols: BNBUSDT, BTCUSDT, ETHUSDT, SOLUSDT',
            '22 of 28 fills on measured venues were measured against public trades.',
            `Not measured, ${NO_PRINT}: 3`,
            'Not measured, another stored reason: 1',
            'Awaiting measurement: 2',
            'binance: 28 fills, measured against public trades',
            'bybit: 2 fills, stored, not measured',
            'okx: 1 fill, stored, not measured',
            'Binance answers fill history per symbol, in windows of at most 24 hours. The lookback chosen for this connection is the last 90 days.',
            'Bybit answers fill history in windows of at most 7 days per query. A sync reads at most the last 30 days of Bybit fills, for BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT.',
            'OKX answers fill history for the last 3 months. A sync reads at most the last 30 days of OKX fills, for BTCUSDT, ETHUSDT, BNBUSDT, SOLUSDT.',
        ]);
    });
    it('has no window, reason or awaiting line when there is nothing to put in them', () => {
        expect(coverageLines(buildCoverage([], REAL))).toEqual(['Fills imported: 0', 'Insufficient data: no fills are stored for this account.']);
    });
    it('contains no advice or prediction wording', () => {
        expect(findAdviceTerms(coverageLines(buildCoverage(GROUPS, REAL)).join('\n'))).toEqual([]);
    });
});
