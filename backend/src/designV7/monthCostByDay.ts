/**
 * Design v7, Act 6: the month's cost by day for the demo account, offline.
 *
 * It calls the product's own `costByDay` (the function behind GET /api/audit/cost-by-day) on the demo files committed in
 * ml-service/demo_v2/out, so the bar the lab shows for the day is the bar the Costs page draws. It reads files and writes one
 * JSON file; it opens no database connection and touches no Atlas data. Run (from backend/):
 *   npx ts-node --transpile-only src/designV7/monthCostByDay.ts
 * Excluded from the production build (tsconfig "exclude").
 */
import { createHash } from 'crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import path from 'path';
import { costByDay, type DayRow } from '../services/costByDay';

export interface MonthExport { window: { from: string; to: string }; days: DayRow[] }

export function monthCostByDay(orders: any[], measurements: any[], fromIso: string, toIso: string): MonthExport {
    const from = new Date(fromIso), to = new Date(toIso);
    if (!(from.getTime() < to.getTime())) throw new Error('window: the end must be after the start');
    return { window: { from: from.toISOString(), to: to.toISOString() }, days: costByDay(orders, measurements, { from, to }) };
}

if (require.main === module) {
    const repo = path.resolve(__dirname, '../../..');
    const dir = path.join(repo, 'ml-service/demo_v2/out/demo-moderate');
    const files = ['orders.json', 'order_measurements.json'] as const;
    const raw = files.map(f => readFileSync(path.join(dir, f)));
    const [orders, measurements] = raw.map(b => JSON.parse(b.toString('utf8')));
    const out = {
        account: 'demo-moderate',
        producedBy: 'backend/src/designV7/monthCostByDay.ts (calls services/costByDay.ts costByDay)',
        sources: Object.fromEntries(files.map((f, i) => [`ml-service/demo_v2/out/demo-moderate/${f}`, createHash('sha256').update(raw[i]).digest('hex')])),
        ...monthCostByDay(orders, measurements, '2024-01-01T00:00:00.000Z', '2024-02-01T00:00:00.000Z'),
    };
    const target = path.join(repo, 'ml-service/design_v7/inputs/month_cost_by_day.json');
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(out, null, 1) + '\n');
    console.log('wrote', target, out.days.length, 'days');
}
