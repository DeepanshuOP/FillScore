import { siteFetch } from '../../lib/demo/store';
import { serverApiBase } from '../../lib/serverApiBase';
import type { ShareCardData } from './shareCard';

/**
 * The one served source of the public score card: GET /api/audit/share/:userId (demo accounts only; anything else is a 404 and the
 * page says the card is no longer available). The page, its title and the share image all call this and print `shareCardView` of it.
 * The user id is encoded: a decoded "../" must not reach another route (security review M9). A body of an unexpected shape is
 * treated as no card, never as a card with made-up values.
 */
export async function fetchShareCard(userId: string, revalidate: number): Promise<ShareCardData | null> {
  try {
    // cached for `revalidate` seconds; not under the e2e flag (its demo values change every run and Next keeps its data cache across builds)
    const r = await siteFetch(`${serverApiBase()}/audit/share/${encodeURIComponent(userId)}`, process.env.FILLSCORE_E2E ? { cache: 'no-store' } : { next: { revalidate } });
    if (!r.ok) return null;
    const b = await r.json() as Partial<ShareCardData> | null;
    const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
    if (!b || !b.counts || !num(b.counts.orders) || !num(b.counts.fills) || typeof b.period !== 'string' || typeof b.exchange !== 'string') return null;
    if (b.dataSource !== 'synthetic-demo' && b.dataSource !== 'real-user') return null;
    const grade = (g: unknown): g is { grade: string; score: number } => !!g && typeof (g as { grade?: unknown }).grade === 'string' && num((g as { score?: unknown }).score);
    return {
      measured: b.measured && grade(b.measured) && typeof b.measured.scoringVersion === 'string' ? b.measured : null,
      locked: grade(b.locked) ? { grade: b.locked.grade, score: b.locked.score } : null,
      counts: { orders: b.counts.orders, fills: b.counts.fills },
      makerRatio: num(b.makerRatio) ? b.makerRatio : null,
      period: b.period, exchange: b.exchange, dataSource: b.dataSource,
    };
  } catch {
    return null;
  }
}
