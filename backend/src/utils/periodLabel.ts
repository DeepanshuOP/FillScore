/** "Jan 1 - Jan 31, 2024" in UTC (never the host's zone), or "All Time" when the period has no start or no end. */
export function periodLabel(start?: Date | string | null, end?: Date | string | null): string {
    if (!start || !end) return 'All Time';
    const s = new Date(start).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const e = new Date(end).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    return `${s} - ${e}`;
}
