/** What the onboarding page shows after a sync. A score or grade the server did not send stays null: it is never 0 or "-". */
export interface SyncResultView {
  fillScore: number | null;
  grade: string | null;
  tradesIngested: number;
  tradesScored: number;
}

export function toSyncResult(r: { fillScore?: number | null; grade?: string | null; tradesIngested?: number; tradesScored?: number }): SyncResultView {
  return {
    fillScore: typeof r.fillScore === 'number' && Number.isFinite(r.fillScore) ? r.fillScore : null,
    grade: r.grade ? r.grade : null,
    tradesIngested: r.tradesIngested ?? 0,
    tradesScored: r.tradesScored ?? 0,
  };
}

/** A count as the page writes it: the served number, or "not computed yet" when the server sent none (a sync cut short by the time cap). */
export function countText(count: number | null | undefined): string {
  return count == null ? 'not computed yet' : String(count);
}

/** The score as the page writes it: one decimal and its scale, or "not computed yet". */
export function scoreText(score: number | null): string {
  return score === null ? 'not computed yet' : `${score.toFixed(1)} / 100`;
}
