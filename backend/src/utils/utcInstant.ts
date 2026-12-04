// Framework-free (no zod, no express): the frontend type check imports services/window.ts, so everything it reaches
// must compile with the frontend's dependencies only. The zod schemas that use this live in validation/schemas.ts.
const UTC_INSTANT = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z)?$/;
export function parseUtcInstant(s: string): Date | null {
    const m = UTC_INSTANT.exec(s);
    if (!m) return null;
    const [y, mo, d, h = '0', mi = '0', se = '0', ms = '0'] = m.slice(1);
    const t = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se, +ms.padEnd(3, '0'));
    const date = new Date(t);
    // the calendar must round-trip: month 13, February 30 and hour 24 do not exist
    if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +mo - 1 || date.getUTCDate() !== +d
        || date.getUTCHours() !== +h || date.getUTCMinutes() !== +mi || date.getUTCSeconds() !== +se) return null;
    return date;
}
