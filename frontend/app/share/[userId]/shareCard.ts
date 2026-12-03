/**
 * The public score card as one view (live-site fixes, step 2, 2026-12-03). `GET /api/audit/share/:userId` serves the numbers once (the
 * measured v2 grade and score, the locked v1 grade and score, the counts of orders and fills, the maker ratio); this pure function turns
 * them into every string the card uses: the page title, the description, the card's lines, the share-link text and the share image's
 * lines. The page, the image and the share buttons print these strings and format nothing themselves, so the title's grade and the
 * card's grade cannot differ. Grades and scores go through the shared formatter (`formatGradeLine`, one decimal); no number is computed.
 */
import { formatGradeLine, formatScore } from '../../ui/format';

export interface ShareCardData {
  measured: { grade: string; score: number; scoringVersion: string } | null;
  locked: { grade: string; score: number } | null;
  counts: { orders: number; fills: number };
  makerRatio: number | null;
  period: string;
  exchange: string;
  dataSource: 'synthetic-demo' | 'real-user';
}

export interface ShareCardView {
  title: string;
  description: string;
  shareTitle: string;
  shareText: string;
  /** "245 orders and 607 fills": the served counts in words (the image's footer). */
  countsLine: string;
  /** The leading grade: the measured one, else the locked rule-based one; null when the account has neither. */
  lead: { line: string; label: string; grade: string } | null;
  /** The sentence for a card with no grade at all. */
  leadMissing: string;
  /** The locked v1 grade beside a measured lead ("B, 84.8"); null when it is the lead itself or does not exist. */
  locked: string | null;
  rows: Array<{ label: string; value: string }>;
  provenance: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Integer percent, one decimal under 10% (the proposal's share format). */
const shareOf = (ratio: number) => { const p = ratio * 100; return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`; };

export function shareCardView(d: ShareCardData): ShareCardView {
  const lead = d.measured
    ? { line: formatGradeLine(d.measured.grade, d.measured.score), label: `Measured grade (scoring ${d.measured.scoringVersion})`, grade: d.measured.grade }
    : d.locked
      ? { line: formatGradeLine(d.locked.grade, d.locked.score), label: 'Rule-based grade (scoring v1, locked)', grade: d.locked.grade }
      : null;
  const counted = `${plural(d.counts.orders, 'order', 'orders')} and ${plural(d.counts.fills, 'fill', 'fills')}`;
  const title = lead ? `FillScore score card: ${lead.line}` : 'FillScore score card';
  return {
    title,
    description: lead ? `${lead.label}: ${lead.line}, across ${counted}.` : `Execution quality across ${counted}.`,
    shareTitle: title,
    countsLine: counted,
    shareText: lead ? `FillScore: ${lead.line} over ${counted}.` : `FillScore score card: ${counted}.`,
    lead,
    leadMissing: 'Insufficient data: no grade has been computed for this account.',
    locked: d.measured && d.locked ? `${d.locked.grade}, ${formatScore(d.locked.score)}` : null,
    rows: [
      { label: 'Orders', value: String(d.counts.orders) },
      { label: 'Fills', value: String(d.counts.fills) },
      { label: 'Maker share of fills', value: d.makerRatio === null ? 'insufficient data' : shareOf(d.makerRatio) },
      { label: 'Venue', value: d.exchange },
      { label: 'Period', value: d.period },
    ],
    provenance: d.dataSource === 'synthetic-demo' ? 'Synthetic trader, real prices' : 'Your exchange data',
  };
}
