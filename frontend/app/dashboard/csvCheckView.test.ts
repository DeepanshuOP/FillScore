import { describe, it, expect } from 'vitest';
import { describeCsvCheck, describeSampleCheck, parseRetryAfter, plainReason, SAMPLE_LABEL, buildCsvRequest, fileIsTooLarge, CSV_COPY, type CsvCheckApi } from './csvCheckView';
import { findAdviceTerms } from '../../../backend/src/constants/adviceTerms';

/**
 * Hand-computed from the ml-service fixture (tests/csv_import/test_service.py): two fills, a buy of 1.0 at 100.02 and a sell of 1.0 at
 * 99.98, the mid before each 100.00, so 2.0 bps each against the mid and fees of 16.0 bps; cost against the mid 0.04 and fees 0.32 in USD.
 */
const fill = (o: Record<string, unknown> = {}) => ({
  txid: 'T1', order_id: 'O1', symbol: 'BTCUSDT', side: 1, ts_ms: 1705327201123, price: 100.02, qty: 1, cost: 100.02, fee_bps: 16, fee_usd: 0.160032,
  taker: true, mid: 100, quote_quality: 'both_sides', eff_half_bps: 2, total_bps: 18, cost_usd: 0.020004, unmeasured_reason: null, market_data: [], ...o,
});
const api = (o: Partial<CsvCheckApi> = {}): CsvCheckApi => ({
  format: 'kraken', provenance: 'Read with the column layout of Kraken\'s documented Trades export. That reading is built from Kraken\'s documentation and is not yet checked against a real file.',
  fee_known: true, stored: false,
  summary: { fills: 2, measured: 2, unmeasured: 0, unmeasured_reasons: {}, median_eff_half_bps: 2, weighted_eff_half_bps: 2, total_eff_cost_usd: 0.04, total_fee_usd: 0.32, weighted_fee_bps: 16 },
  fills: [fill(), fill({ txid: 'T2', side: -1, ts_ms: 1705327211123, price: 99.98, cost: 99.98, fee_usd: 0.159968, cost_usd: 0.019996 })],
  skipped: [], assumptions: ['The reference market is Binance\'s USDT market. That is an assumption.'], limits: { max_fills: 200, max_chars: 200000, market_data_deadline_s: 60 }, ...o,
} as CsvCheckApi);

// Design v5 step 4 (orders of 2026-11-26): the result is tiles plus a table. Hand values from the fixture above: 2 of 2 compared; median 2.0 bps,
// weighted 2.0 bps; the fills cost 0.04 against the mid; fees 0.32 USD at 16.0 bps weighted. A file with no fee column has a Fees tile that says so
// (never $0.00); nothing compared leaves one tile and no invented figure.
describe('check tiles', () => {
  it('four tiles for a measured file with fees', () => {
    expect(describeCsvCheck(200, api()).tiles).toEqual([
      { id: 'compared', label: 'Fills compared', value: '2 of 2', sub: 'with the public price at their second' },
      { id: 'median', label: 'Median cost against the mid-price', value: '2.0 bps', sub: 'weighted by size: 2.0 bps' },
      { id: 'cost', label: 'Cost against the mid-price', value: '$0.04', sub: 'all compared fills together' },
      { id: 'fees', label: 'Fees in the file', value: '$0.32', sub: '16.0 bps of the traded value, weighted' },
    ]);
  });
  it('a sample file says its fees were set with the file', () => {
    const t = describeSampleCheck(200, { ...api(), sample: { label: SAMPLE_LABEL, sha256: 'x' } }).tiles.find((x) => x.id === 'fees');
    expect(t).toEqual({ id: 'fees', label: 'Fees in the sample file', value: '$0.32', sub: 'set when the file was made; no exchange stated them' });
  });
  it('no fee column: the fees tile says so in words', () => {
    const t = describeCsvCheck(200, api({ fee_known: false })).tiles.find((x) => x.id === 'fees');
    expect(t).toEqual({ id: 'fees', label: 'Fees', value: 'not in the file', sub: 'The file has no fee column, so fees were not part of this check.' });
  });
  it('nothing compared: one tile, no invented figure', () => {
    const v = describeCsvCheck(200, api({ summary: { fills: 2, measured: 0, unmeasured: 2, unmeasured_reasons: {}, median_eff_half_bps: null, weighted_eff_half_bps: null, total_eff_cost_usd: null, total_fee_usd: null, weighted_fee_bps: null } }));
    expect(v.tiles).toEqual([{ id: 'compared', label: 'Fills compared', value: '0 of 2', sub: 'with the public price at their second' }]);
  });
  it('an error has no tiles', () => {
    expect(describeCsvCheck(401, null).tiles).toEqual([]);
  });
});

describe('words: no "broker" in what a user reads', () => {
  it('the copy and the mapping option say exchange', () => {
    expect(JSON.stringify(CSV_COPY).toLowerCase()).not.toContain('broker');
    expect(CSV_COPY.hint).toContain('another exchange');
  });
});

describe('describeCsvCheck', () => {
  it('states what was compared, in past tense, with the numbers of the API', () => {
    const v = describeCsvCheck(200, api());
    expect(v.error).toBeNull();
    expect(v.headline).toBe('2 of 2 fills were compared with the public price at their second.');
    expect(v.lines).toEqual([
      'Median cost against the mid-price just before each fill: 2.0 bps (weighted by size: 2.0 bps).',
      'Together, the fills cost $0.04 against the mid-price.',
      'Fees stated in the file: $0.32 (16.0 bps of the traded value, weighted).',
    ]);
    expect(v.rows).toHaveLength(2);
    expect(v.rows[0]).toMatchObject({ time: '2024-01-15 14:00:01 UTC', symbol: 'BTCUSDT', side: 'buy', price: '100.02', quantity: '1', cost: '2.0 bps', fee: '16.0 bps', note: '' });
    expect(v.rows[1].side).toBe('sell');
    expect(v.provenance).toMatch(/not yet checked against a real file/);
    expect(v.assumptions).toHaveLength(1);
  });

  it('copy is advice-free and says correlation-free things only', () => {
    const v = describeCsvCheck(200, api());
    const text = [v.headline, ...v.lines, v.provenance, ...v.assumptions, ...Object.values(CSV_COPY)].join(' ');
    expect(findAdviceTerms(text)).toEqual([]);
    expect(text).not.toMatch(/because|caused|due to|should|could save/i);
  });

  it('a fill that could not be compared is listed with its reason and is not a zero', () => {
    const b = api({ fills: [fill(), fill({ txid: 'T3', eff_half_bps: null, cost_usd: null, total_bps: null, mid: null, unmeasured_reason: 'no fresh print within 5000 ms before the fill' })],
      summary: { ...api().summary, fills: 2, measured: 1, unmeasured: 1, unmeasured_reasons: { 'no fresh print within 5000 ms before the fill': 1 } } });
    const v = describeCsvCheck(200, b);
    expect(v.headline).toBe('1 of 2 fills were compared with the public price at their second.');
    expect(v.rows[1].cost).toBe('insufficient data');
    // design v5 (PROPOSAL §4 row 15): the service's reason ("... 5000 ms ...") is worded for a reader: 5000 ms is 5 s, "print" is "public trade"
    expect(v.rows[1].note).toBe('no public trade within 5 s before this fill');
    expect(v.unmeasured).toEqual(['1 fill: no public trade within 5 s before this fill']);
  });

  it('plainReason words the two reasons the service writes and leaves any other reason as sent', () => {
    expect(plainReason('no fresh print within 5000 ms before the fill')).toBe('no public trade within 5 s before this fill');
    expect(plainReason('no fresh print within 2500 ms before the fill')).toBe('no public trade within 2.5 s before this fill');
    expect(plainReason('market data could not be fetched')).toBe('public trades could not be fetched for this fill');
    expect(plainReason('something new')).toBe('something new');
  });

  it('says "insufficient data" when no fill could be compared', () => {
    const b = api({ summary: { ...api().summary, measured: 0, unmeasured: 2, median_eff_half_bps: null, weighted_eff_half_bps: null, total_eff_cost_usd: null, total_fee_usd: null, weighted_fee_bps: null,
      unmeasured_reasons: { 'market data could not be fetched': 2 } }, fills: [fill({ eff_half_bps: null, cost_usd: null, unmeasured_reason: 'market data could not be fetched' }), fill({ eff_half_bps: null, cost_usd: null, unmeasured_reason: 'market data could not be fetched' })] });
    const v = describeCsvCheck(200, b);
    expect(v.headline).toBe('Insufficient data: no fill could be compared with the public price.');
    expect(v.lines).toEqual([]);
    expect(v.unmeasured).toEqual(['2 fills: public trades could not be fetched for this fill']);   // design v5 wording of the same reason
  });

  it('a file without a fee column says fees were not part of the check, and shows no fee', () => {
    const b = api({ fee_known: false, summary: { ...api().summary, total_fee_usd: null, weighted_fee_bps: null }, fills: [fill({ fee_bps: null, fee_usd: null, total_bps: null })] });
    const v = describeCsvCheck(200, b);
    expect(v.lines).toContain('The file has no fee column, so fees were not part of this check.');
    expect(v.rows[0].fee).toBe('not in the file');
  });

  it('lists skipped rows by number and reason, counted', () => {
    const v = describeCsvCheck(200, api({ skipped: [{ row: 4, reason: 'margin trade' }, { row: 9, reason: 'margin trade' }, { row: 11, reason: 'unknown side' }] }));
    expect(v.skipped).toEqual(['2 rows skipped: margin trade (rows 4, 9)', '1 row skipped: unknown side (row 11)']);
  });

  it('maps errors to fixed sentences', () => {
    expect(describeCsvCheck(401, null).error).toMatch(/Sign in/);
    expect(describeCsvCheck(403, { detail: { code: 'demo_account' } }).error).toMatch(/sample accounts/i);
    expect(describeCsvCheck(429, { detail: { code: 'csv_check_limit' } }).error).toMatch(/6 checks an hour/);
    expect(describeCsvCheck(413, { detail: { code: 'file_too_large', message: 'x' } }).error).toMatch(/too large/i);
    expect(describeCsvCheck(400, { detail: { code: 'too_many_fills', message: 'This file has 201 fills. At most 200 can be checked at once. Split the file by date and check each part.' } }).error)
      .toBe('This file has 201 fills. At most 200 can be checked at once. Split the file by date and check each part.');
    expect(describeCsvCheck(400, { detail: { code: 'not_readable', message: 'this is not a Kraken Trades export: missing columns: fee' } }).error).toContain('missing columns: fee');
    expect(describeCsvCheck(500, null).error).toMatch(/could not be checked/i);
    expect(describeCsvCheck(0, null).error).toMatch(/could not be checked/i);
  });

  it('tells apart the budget, a check already running, a busy service and a market-data pause', () => {
    expect(describeCsvCheck(429, { detail: { code: 'csv_check_limit' } }).error).toMatch(/6 checks an hour/);
    expect(describeCsvCheck(429, { detail: { code: 'csv_check_busy', message: 'x' } }).error).toMatch(/running|busy/i);
    expect(describeCsvCheck(429, null).error).toMatch(/6 checks an hour/);
    expect(describeCsvCheck(503, { detail: { code: 'market_data_busy' } }).error).toBe('The public market-data source asked for a pause. Try again in a few minutes.');
  });

  it('shows the file\'s own text from an error only for the codes whose messages hold counts and column names', () => {
    const v = describeCsvCheck(400, { detail: { code: 'something_else', message: 'SECRET row text' } });
    expect(v.error).not.toContain('SECRET');
  });
});

describe('fileIsTooLarge', () => {
  it('is true above 200,000 characters (the service refuses more), so the file is not sent', () => {
    expect(fileIsTooLarge('x'.repeat(200_000))).toBe(false);
    expect(fileIsTooLarge('x'.repeat(200_001))).toBe(true);
  });
});

describe('buildCsvRequest', () => {
  it('Kraken: only the file', () => {
    expect(buildCsvRequest('kraken', 'a,b', {})).toEqual({ format: 'kraken', csv: 'a,b' });
  });
  it('mapped: empty optional fields are left out and the time format is kept', () => {
    const r = buildCsvRequest('mapped', 'x', { time: ' Time ', pair: 'Product', side: 'Side', price: 'Price', quantity: 'Size', fee: '', fee_currency: '', id: '', base: '', quote: '', time_format: 'epoch_ms' });
    expect(r).toEqual({ format: 'mapped', csv: 'x', mapping: { time: 'Time', pair: 'Product', side: 'Side', price: 'Price', quantity: 'Size', time_format: 'epoch_ms' } });
  });
});

// A5 (orders of 2026-11-23): "Try the sample file". The backend's POST /api/check/sample answers with the ml-service's check result plus
// `sample`, or with `{ code, message }`. The result is labelled; a user's own file is not.
describe('describeSampleCheck', () => {
  it('a result carries the label "Sample file: synthetic fills, real prices"; a user\'s own file carries none', () => {
    expect(SAMPLE_LABEL).toBe('Sample file: synthetic fills, real prices');
    const v = describeSampleCheck(200, { ...api(), sample: { label: SAMPLE_LABEL, sha256: 'x' } });
    expect(v.error).toBeNull();
    expect(v.sampleLabel).toBe(SAMPLE_LABEL);
    expect(v.headline).toBe('2 of 2 fills were compared with the public price at their second.');
    expect(describeCsvCheck(200, api()).sampleLabel).toBeNull();
  });
  // 2026-11-26 (step 4): "broker" leaves the user-facing words; the sentence now says "no exchange stated them". The fact asserted is unchanged.
  it('the fee line of a sample says the fees were set when the file was made, not stated by an exchange (review 2026-11-23)', () => {
    const v = describeSampleCheck(200, { ...api(), sample: { label: SAMPLE_LABEL, sha256: 'x' } });
    expect(v.lines).toEqual([
      'Median cost against the mid-price just before each fill: 2.0 bps (weighted by size: 2.0 bps).',
      'Together, the fills cost $0.04 against the mid-price.',
      'Fees in the sample file: $0.32 (16.0 bps of the traded value, weighted). They were set when the file was made; no exchange stated them.',
    ]);
    expect(describeCsvCheck(200, api()).lines[2]).toBe('Fees stated in the file: $0.32 (16.0 bps of the traded value, weighted).');   // a user's file is unchanged
  });
  it('a sample result without the sample marker is refused, never shown as a sample', () => {
    expect(describeSampleCheck(200, api()).error).toBe('The sample file could not be checked. Please try again.');
  });
  it('limits and pauses read in plain words (3 an hour per IP, the day cap, a pause, not configured)', () => {
    expect(describeSampleCheck(429, { code: 'SAMPLE_IP_LIMIT' }).error).toBe('The sample file can be checked 3 times an hour. Try again later.');
    expect(describeSampleCheck(429, { code: 'SAMPLE_DAY_LIMIT' }).error).toBe('The sample file has been checked as often as it can be today. Try again tomorrow.');
    expect(describeSampleCheck(503, { code: 'market_data_busy' }).error).toBe('The public market-data source asked for a pause. Try again in a few minutes.');
    expect(describeSampleCheck(503, { code: 'sample_unavailable' }).error).toBe('The sample file cannot be checked right now.');
    expect(describeSampleCheck(502, { code: 'sample_failed' }).error).toBe('The sample file could not be checked. Please try again.');
    expect(describeSampleCheck(0, null).error).toBe('The sample file could not be checked. Please try again.');
  });
});

// Live-site fixes, step 1 (2026-12-03): the sample answered "The service is busy with other checks" for every 429 that was not one of its two
// limits, and for nothing else's words. Each real cause now has its own sentence; "busy" is said only when the service's own gate is full.
describe('each cause of a refused check in its own words', () => {
  const sample = (status: number, body: unknown, retry?: number) => describeSampleCheck(status, body, retry).error;

  it('"busy" is said only for the service\'s own full gate (csv_check_busy)', () => {
    expect(sample(429, { code: 'csv_check_busy' })).toBe('The service is busy with other checks. Try again in a minute.');
  });
  it('the backend\'s general limit (RATE_LIMIT) says an address reached its limit, with the served wait', () => {
    // 540 s = 9 min exactly: ceil(540 / 60) = 9
    expect(sample(429, { error: 'Too many requests', code: 'RATE_LIMIT' }, 540))
      .toBe('The server limits how many requests one network address can send in 15 minutes, and this address reached it. Try again in about 9 min.');
    expect(sample(429, { error: 'Too many requests', code: 'RATE_LIMIT' }))
      .toBe('The server limits how many requests one network address can send in 15 minutes, and this address reached it. Try again in a few minutes.');
  });
  it('a 429 with no known cause says so, and is never called busy', () => {
    const want = 'The server answered "too many requests" (429) without saying why. Try again in a few minutes.';
    expect(sample(429, null)).toBe(want);
    expect(sample(429, { code: 'something_new' })).toBe(want);
    expect(sample(429, '<html>Too Many Requests</html>')).toBe(want);
  });
  it('an exchange pause says the exchange paused our requests and when it ends (rounded up to whole minutes; seconds under a minute)', () => {
    // 240 s = 4 min; 61 s -> ceil(61/60) = 2 min; 45 s stays seconds
    expect(sample(503, { code: 'market_data_busy' }, 240)).toBe('The exchange paused our requests for public prices. The pause ends in about 4 min.');
    expect(sample(503, { code: 'market_data_busy' }, 61)).toBe('The exchange paused our requests for public prices. The pause ends in about 2 min.');
    expect(sample(503, { code: 'market_data_busy' }, 45)).toBe('The exchange paused our requests for public prices. The pause ends in 45 s.');
    expect(sample(503, { code: 'market_data_busy' })).toBe('The public market-data source asked for a pause. Try again in a few minutes.');   // no served end: the old sentence
  });
  it('a service that did not answer (a start-up or a timeout) is not "busy" and not a generic failure', () => {
    expect(sample(502, { code: 'sample_unreachable' })).toBe('The check service did not answer. It may be starting up; try again in a minute.');
    expect(sample(502, { code: 'sample_failed' })).toBe('The sample file could not be checked. Please try again.');   // it answered with an error: unchanged
  });
  it('no sentence but the full gate\'s contains "busy"', () => {
    const others = [sample(429, { code: 'RATE_LIMIT' }, 60), sample(429, null), sample(503, { code: 'market_data_busy' }, 240), sample(502, { code: 'sample_unreachable' }),
      sample(429, { code: 'SAMPLE_IP_LIMIT' }), sample(429, { code: 'SAMPLE_DAY_LIMIT' }), sample(503, { code: 'sample_unavailable' })];
    for (const m of others) expect(m).not.toMatch(/busy/i);
  });
  it('a user\'s own file reads the same pause and the same general limit', () => {
    expect(describeCsvCheck(503, { detail: { code: 'market_data_busy' } }, 240).error).toBe('The exchange paused our requests for public prices. The pause ends in about 4 min.');
    expect(describeCsvCheck(429, { error: 'Too many requests', code: 'RATE_LIMIT' }, 120).error)
      .toBe('The server limits how many requests one network address can send in 15 minutes, and this address reached it. Try again in about 2 min.');
  });
  it('parseRetryAfter reads whole seconds only (a date, zero, a negative or nothing is no served end)', () => {
    expect(parseRetryAfter('240')).toBe(240);
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter('')).toBeUndefined();
    expect(parseRetryAfter('0')).toBeUndefined();
    expect(parseRetryAfter('-5')).toBeUndefined();
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT')).toBeUndefined();
  });
});
