/**
 * `npm run aggregates:rebuild` (phase A, 2026-12-05): build the order aggregates of one account or of every account that has orders.
 * It reads the address of the database from the environment variable MONGODB_URI only (no .env file is read here), refuses an address that is
 * not one local host unless `--i-understand` is given, and never prints the address. Deepanshu runs it on Atlas himself:
 *   MONGODB_URI=<atlas address> npm run aggregates:rebuild -- --i-understand [--account <id>] [--dry-run]
 * A rebuild writes only `order_aggregates` and `order_aggregate_meta`: it does not touch orders, trades or measurements, and it never
 * deletes dirty marks. It is safe to run again; each run makes a new build and then removes the older one.
 */
import mongoose from 'mongoose';
import { assertLocalUri } from '../../perf/perfData';
import { Order } from '../../models/Order';
import { rebuildAccount } from './store';

export interface RebuildArgs { account: string | null; dryRun: boolean; iUnderstand: boolean }

export function parseArgs(argv: string[]): RebuildArgs {
    const out: RebuildArgs = { account: null, dryRun: false, iUnderstand: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--dry-run') out.dryRun = true;
        else if (a === '--i-understand') out.iUnderstand = true;
        else if (a === '--account') { const v = argv[++i]; if (!v || v.startsWith('--')) throw new Error('--account needs an account id'); out.account = v; }
        else throw new Error(`unknown argument: ${a}`);
    }
    return out;
}

/** The target must be one local host, or the caller must have said `--i-understand`. Errors never contain the address. */
export function checkTarget(uri: string | undefined, iUnderstand: boolean): void {
    if (!uri) throw new Error('MONGODB_URI is not set');
    try { assertLocalUri(uri); } catch {
        if (!iUnderstand) throw new Error('MONGODB_URI is not a local address: pass --i-understand to run against it (this writes order_aggregates and order_aggregate_meta there)');
    }
}

export async function runRebuild(argv: string[], env: Record<string, string | undefined>, log: (line: string) => void): Promise<{ accounts: number; rebuilt: number }> {
    const args = parseArgs(argv);
    checkTarget(env.MONGODB_URI, args.iUnderstand);
    const opened = mongoose.connection.readyState === 0;   // close only a connection this run opened (a test shares one)
    if (opened) await mongoose.connect(env.MONGODB_URI!);
    try {
        const ids = args.account ? [args.account] : (await Order.distinct('accountId')).map(String).sort();
        log(`${args.dryRun ? 'dry run: ' : ''}${ids.length} account(s) with orders${args.account ? ' (one chosen)' : ''}`);
        let rebuilt = 0;
        for (const id of ids) {
            if (args.dryRun) { log(`  would rebuild ${id.slice(0, 6)}… (${await Order.countDocuments({ accountId: id })} orders)`); continue; }
            const r = await rebuildAccount(id);
            rebuilt++;
            log(`  rebuilt ${id.slice(0, 6)}…: ${r.orders} orders, ${r.days} day buckets, ${r.ms} ms`);
        }
        log(args.dryRun ? 'dry run: nothing written' : `done: ${rebuilt} account(s) rebuilt`);
        return { accounts: ids.length, rebuilt };
    } finally {
        if (opened) await mongoose.disconnect();
    }
}
