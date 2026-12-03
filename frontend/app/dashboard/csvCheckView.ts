/**
 * View model for the broker-file check (M6 §1). Pure. Every number comes from POST /ml/csv/check, where deterministic code compared each
 * fill with the public price at its second; the sentences only arrange them, in past tense, and state what could not be compared. An error
 * shows a fixed sentence; the server's text is shown only for the four codes whose messages hold counts and column names, never file rows.
 */
import { formatSignedBps as formatBps, formatUsd } from '../ui/format';

export const CSV_COPY = {
  title: 'Check an exchange export against public prices',   // design v5, D13: crypto users say "exchange export"
  hint: 'Choose a trade-history CSV from Kraken, or map the columns of another exchange\'s file. Each fill is compared with the public price at its second. '
    + 'The file is read once to make this check and is not stored.',
  button: 'Check the file',
} as const;

export interface CsvFillApi {
  txid: string; order_id: string; symbol: string | null; side: number; ts_ms: number; price: number; qty: number; cost: number;
  fee_bps: number | null; fee_usd: number | null; taker: boolean | null; mid: number | null; quote_quality: string | null;
  eff_half_bps: number | null; total_bps: number | null; cost_usd: number | null; unmeasured_reason: string | null; market_data: unknown[];
}
export interface CsvCheckApi {
  format: 'kraken' | 'mapped'; provenance: string; fee_known: boolean; stored: false;
  summary: { fills: number; measured: number; unmeasured: number; unmeasured_reasons: Record<string, number>; median_eff_half_bps: number | null;
    weighted_eff_half_bps: number | null; total_eff_cost_usd: number | null; total_fee_usd: number | null; weighted_fee_bps: number | null };
  fills: CsvFillApi[]; skipped: Array<{ row: number; reason: string }>; assumptions: string[];
  limits: { max_fills: number; max_chars: number; market_data_deadline_s: number };
}
export interface CsvRow { key: string; time: string; symbol: string; side: string; price: string; quantity: string; cost: string; fee: string; note: string }
/** One figure card of the result (design v5 step 4): every value is the server's summary, formatted. */
export interface CsvTile { id: 'compared' | 'median' | 'cost' | 'fees'; label: string; value: string; sub: string }
export interface CsvCheckView {
  error: string | null; headline: string | null; lines: string[]; tiles: CsvTile[]; rows: CsvRow[]; unmeasured: string[]; skipped: string[];
  provenance: string | null; assumptions: string[];
  /** Set only on the sample file's result (A5); null for a user's own file. */
  sampleLabel: string | null;
}

const NO_FEE_LINE = 'The file has no fee column, so fees were not part of this check.';
const SHOWN_ERROR_CODES = new Set(['too_many_fills', 'no_fills', 'not_readable', 'unknown_format']);

const usd = formatUsd;
const num = (v: number): string => String(Number(v.toPrecision(10)));
const when = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const empty = { headline: null, lines: [], tiles: [], rows: [], unmeasured: [], skipped: [], provenance: null, assumptions: [], sampleLabel: null };

/** The `Retry-After` header as whole seconds, or undefined (absent, zero, negative, or an HTTP date: no served end is claimed). */
export function parseRetryAfter(value: string | null | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value.trim())) return undefined;
  const s = Number(value.trim());
  return s > 0 ? s : undefined;
}

/** A served wait in words: under a minute in seconds, else rounded up to whole minutes (the served seconds are only rounded, never invented). */
const waitWords = (s: number): string => (s < 60 ? `in ${s} s` : `in about ${Math.ceil(s / 60)} min`);

/** The exchange's pause on our requests (a 418 or 429 from the public market-data source), with its end when the service served one. */
function pauseMessage(retryAfterS?: number): string {
  return retryAfterS === undefined
    ? 'The public market-data source asked for a pause. Try again in a few minutes.'
    : `The exchange paused our requests for public prices. The pause ends ${waitWords(retryAfterS)}.`;
}

/** The backend's general per-address limit (code RATE_LIMIT, 600 requests in 15 minutes): its own cause, not the service being busy. */
function addressLimitMessage(retryAfterS?: number): string {
  return 'The server limits how many requests one network address can send in 15 minutes, and this address reached it. '
    + (retryAfterS === undefined ? 'Try again in a few minutes.' : `Try again ${waitWords(retryAfterS)}.`);
}
const topCode = (body: unknown): string | undefined => (body && typeof body === 'object' ? (body as { code?: string }).code : undefined);

export function describeCsvCheck(status: number, body: unknown, retryAfterS?: number): CsvCheckView {
  const err = (error: string): CsvCheckView => ({ error, ...empty });
  if (status === 401) return err('Sign in to check a file.');
  if (status === 403) return err('Sample accounts cannot check a file. Sign in with your own account.');
  if (status === 429) {
    if (topCode(body) === 'RATE_LIMIT') return err(addressLimitMessage(retryAfterS));
    const code = (body as { detail?: { code?: string } } | null)?.detail?.code;
    if (code === 'csv_check_busy') return err('A check is already running, or the service is busy with other checks. Wait a minute, then try again.');
    return err('At most 6 checks an hour and 20 a day. Try again later.');
  }
  if (status === 503) return err(pauseMessage(retryAfterS));
  if (status === 413) return err('The file is too large. Split it by date and check each part.');
  if (status === 400) {
    const d = (body as { detail?: { code?: string; message?: string } } | null)?.detail;
    if (d?.code && SHOWN_ERROR_CODES.has(d.code) && typeof d.message === 'string') return err(d.message);
  }
  if (status !== 200 || !body) return err('The file could not be checked. Please try again.');

  const b = body as CsvCheckApi;
  const s = b.summary;
  const lines: string[] = [];
  if (s.measured > 0) {
    lines.push(`Median cost against the mid-price just before each fill: ${formatBps(s.median_eff_half_bps)} (weighted by size: ${formatBps(s.weighted_eff_half_bps)}).`);
    if (s.total_eff_cost_usd !== null) lines.push(`Together, the fills cost ${usd(s.total_eff_cost_usd)} against the mid-price.`);
    if (b.fee_known && s.total_fee_usd !== null) lines.push(`Fees stated in the file: ${usd(s.total_fee_usd)} (${formatBps(s.weighted_fee_bps)} of the traded value, weighted).`);
  }
  if (!b.fee_known) lines.push(NO_FEE_LINE);

  const rows: CsvRow[] = b.fills.map((f, i) => ({
    key: `${f.txid}:${i}`, time: when(f.ts_ms), symbol: f.symbol ?? 'no reference market', side: f.side > 0 ? 'buy' : 'sell',
    price: num(f.price), quantity: num(f.qty),
    cost: f.eff_half_bps === null ? 'insufficient data' : formatBps(f.eff_half_bps),
    fee: !b.fee_known || f.fee_bps === null ? 'not in the file' : formatBps(f.fee_bps),
    note: f.unmeasured_reason ? plainReason(f.unmeasured_reason) : '',
  }));

  const unmeasured = Object.entries(s.unmeasured_reasons).map(([why, n]) => `${plural(n, 'fill', 'fills')}: ${plainReason(why)}`);
  const groups = new Map<string, number[]>();
  for (const k of b.skipped) groups.set(k.reason, [...(groups.get(k.reason) ?? []), k.row]);
  const skipped = [...groups].map(([why, r]) => `${plural(r.length, 'row', 'rows')} skipped: ${why} (${r.length === 1 ? 'row' : 'rows'} ${r.join(', ')})`);

  const headline = s.measured > 0
    ? `${s.measured} of ${s.fills} ${s.fills === 1 ? 'fill was' : 'fills were'} compared with the public price at their second.`
    : 'Insufficient data: no fill could be compared with the public price.';
  const tiles: CsvTile[] = [{ id: 'compared', label: 'Fills compared', value: `${s.measured} of ${s.fills}`, sub: 'with the public price at their second' }];
  if (s.measured > 0) {
    tiles.push({ id: 'median', label: 'Median cost against the mid-price', value: formatBps(s.median_eff_half_bps), sub: `weighted by size: ${formatBps(s.weighted_eff_half_bps)}` });
    if (s.total_eff_cost_usd !== null) tiles.push({ id: 'cost', label: 'Cost against the mid-price', value: usd(s.total_eff_cost_usd), sub: 'all compared fills together' });
    tiles.push(b.fee_known && s.total_fee_usd !== null
      ? { id: 'fees', label: 'Fees in the file', value: usd(s.total_fee_usd), sub: `${formatBps(s.weighted_fee_bps)} of the traded value, weighted` }
      : { id: 'fees', label: 'Fees', value: 'not in the file', sub: NO_FEE_LINE });
  }
  return { error: null, headline, lines, tiles, rows, unmeasured, skipped, provenance: b.provenance, assumptions: b.assumptions, sampleLabel: null };
}

/**
 * The service's reason for a fill it could not compare, worded for a reader (PROPOSAL §4 row 15): milliseconds as seconds ("5000 ms"
 * is "5 s") and "print" as "public trade". A reason this function does not know is shown exactly as the service sent it. Wording only.
 */
export function plainReason(reason: string): string {
  const age = /^no fresh print within (\d+) ms before the fill$/.exec(reason);
  if (age) return `no public trade within ${Number(age[1]) / 1000} s before this fill`;
  if (reason === 'market data could not be fetched') return 'public trades could not be fetched for this fill';
  return reason;
}

export const SAMPLE_HINT = 'The sample file has 24 synthetic fills at real BTCUSDT prices from 2 to 5 September 2026. It needs no account and nothing of yours is sent. '
  + 'It can be checked 3 times an hour.';

/** The label printed on a sample result (A5). It is the one line that says the fills are synthetic and the prices real. */
export const SAMPLE_LABEL = 'Sample file: synthetic fills, real prices';

/**
 * The answer of POST /api/check/sample: the check's result plus a `sample` marker, or `{ code, message }`. A result without the marker is
 * not shown as a sample (and not at all: the page only calls this route for the sample). Limits and pauses read in fixed sentences.
 */
export function describeSampleCheck(status: number, body: unknown, retryAfterS?: number): CsvCheckView {
  const err = (error: string): CsvCheckView => ({ error, ...empty });
  const code = topCode(body);
  if (status === 429 && code === 'SAMPLE_IP_LIMIT') return err('The sample file can be checked 3 times an hour. Try again later.');
  if (status === 429 && code === 'SAMPLE_DAY_LIMIT') return err('The sample file has been checked as often as it can be today. Try again tomorrow.');
  // "busy" is said only when the service's own gate says so; every other 429 has its own sentence (live-site fixes, step 1, 2026-12-03)
  if (status === 429 && code === 'csv_check_busy') return err('The service is busy with other checks. Try again in a minute.');
  if (status === 429 && code === 'RATE_LIMIT') return err(addressLimitMessage(retryAfterS));
  if (status === 429) return err('The server answered "too many requests" (429) without saying why. Try again in a few minutes.');
  if (status === 503 && code === 'market_data_busy') return err(pauseMessage(retryAfterS));
  if (status === 503) return err('The sample file cannot be checked right now.');
  if (status === 502 && code === 'sample_unreachable') return err('The check service did not answer. It may be starting up; try again in a minute.');
  if (status !== 200 || !body || !(body as { sample?: unknown }).sample) return err('The sample file could not be checked. Please try again.');
  const v = describeCsvCheck(200, body);
  // the sample's fees are made up with the file (0.1% of cost): "stated in the file" would read as an exchange's statement
  const lines = v.lines.map((l) => l.startsWith('Fees stated in the file:')
    ? l.replace('Fees stated in the file:', 'Fees in the sample file:').replace(/\.$/, '. They were set when the file was made; no exchange stated them.') : l);
  const tiles = v.tiles.map((t) => (t.id === 'fees' && t.label === 'Fees in the file'
    ? { ...t, label: 'Fees in the sample file', sub: 'set when the file was made; no exchange stated them' } : t));
  return { ...v, lines, tiles, sampleLabel: SAMPLE_LABEL };
}

/** The service refuses a file of more than 200,000 characters; the page does not send one. */
export const MAX_FILE_CHARS = 200_000;
export const fileIsTooLarge = (text: string): boolean => text.length > MAX_FILE_CHARS;

export type MappingInputs = Partial<Record<'time' | 'pair' | 'base' | 'quote' | 'side' | 'price' | 'quantity' | 'fee' | 'fee_currency' | 'id' | 'time_format', string>>;

export function buildCsvRequest(format: 'kraken' | 'mapped', csv: string, inputs: MappingInputs) {
  if (format === 'kraken') return { format, csv } as const;
  const mapping: Record<string, string> = {};
  for (const [k, v] of Object.entries(inputs)) if (typeof v === 'string' && v.trim()) mapping[k] = v.trim();
  return { format, csv, mapping } as const;
}
