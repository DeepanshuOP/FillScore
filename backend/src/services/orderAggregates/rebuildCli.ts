/**
 * `npm run aggregates:rebuild` (phase A, 2026-12-05): build the order aggregates of one account or of every account that has orders.
 * It reads the address of the database from MONGODB_URI as the backend's environment loader leaves it (src/config/env.ts, imported first by
 * the entry script: the process environment, then backend/.env when run from backend/), never from the command line (F4, order of
 * 2026-12-07: an address typed as an argument is refused without being echoed). It refuses an address that is not one local host unless
 * `--i-understand` is given, and never prints the address. Deepanshu runs it on Atlas himself, from backend/ with the address in backend/.env:
 *   npm run aggregates:rebuild -- --i-understand [--account <id>] [--dry-run]
 * A rebuild writes only `order_aggregates` and `order_aggregate_meta`: it does not touch orders, trades or measurements, and it never
 * deletes dirty marks. It is safe to run again; each run makes a new build and then removes the older one.
 */
import mongoose from 'mongoose';
import { assertLocalUri } from '../../perf/perfData';
import { Order } from '../../models/Order';
import { rebuildAccount } from './store';

export interface RebuildArgs { account: string | null; dryRun: boolean; iUnderstand: boolean; help: boolean }

export const HELP = [
    'npm run aggregates:rebuild -- [--account <id>] [--dry-run] [--i-understand] [--help]',
    '',
    'Builds the order aggregates (order_aggregates, order_aggregate_meta) of one account, or of every account that has orders.',
    '',
    'Database address: MONGODB_URI, as the backend\'s environment loader (src/config/env.ts) leaves it: the process environment first,',
    'then backend/.env when the command runs from backend/. The address is never read from the command line, and it is never printed.',
    '',
    '  --account <id>   rebuild this account only',
    '  --dry-run        count the accounts and their orders; write nothing',
    '  --i-understand   allow an address that is not one local host (this writes order_aggregates and order_aggregate_meta there)',
    '  --help, -h       print this text; connect to nothing',
];

const NO_ADDRESS_ARGS = 'a database address is never read from the command line: set MONGODB_URI in backend/.env or the environment (see --help)';

export function parseArgs(argv: string[]): RebuildArgs {
    const out: RebuildArgs = { account: null, dryRun: false, iUnderstand: false, help: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--help' || a === '-h') out.help = true;
        else if (a === '--dry-run') out.dryRun = true;
        else if (a === '--i-understand') out.iUnderstand = true;
        else if (a === '--account') { const v = argv[++i]; if (!v || v.startsWith('--')) throw new Error('--account needs an account id'); out.account = v; }
        // an address (or an option meant to carry one) on the command line would sit in the shell history: refuse it, and do not repeat it
        else if (/:\/\/|^--(uri|mongodb-uri|mongo-uri|db|database)(=|$)/i.test(a)) throw new Error(NO_ADDRESS_ARGS);
        else throw new Error(`unknown argument (argument ${i + 1}; its value is not repeated): see --help`);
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
    if (args.help) { HELP.forEach(l => log(l)); return { accounts: 0, rebuilt: 0 }; }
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
