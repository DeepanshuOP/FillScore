/**
 * A background tick that folds leftover dirty marks into the stored buckets (phase A, 2026-12-05): marks written by the measurement job after a
 * sync's own refresh, by a sync that died before its refresh, or by a flush after the refresh. Bounded per tick (`refreshSweep`), never throws.
 * Accounts with no current build keep their marks until a rebuild (the rebuild never deletes marks; refresh needs a build).
 */
import { refreshSweep } from './store';

export const SWEEP_INTERVAL_MS = 60_000;

export function startAggregateSweeper(intervalMs = SWEEP_INTERVAL_MS): () => void {
    let running = false;
    const timer = setInterval(async () => {
        if (running) return;
        running = true;
        try { await refreshSweep(); } catch (e: any) { console.error('[aggregates] sweep failed:', e?.name); } finally { running = false; }
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
}
