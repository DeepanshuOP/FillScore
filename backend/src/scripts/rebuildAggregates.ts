/** Entry point of `npm run aggregates:rebuild` (see services/orderAggregates/rebuildCli.ts for what it does and refuses). */
// the backend's environment loader, first: it fills process.env from backend/.env (a variable already set in the environment wins);
// MONGODB_URI is read from process.env below and from nowhere else
import '../config/env';
import { runRebuild } from '../services/orderAggregates/rebuildCli';

runRebuild(process.argv.slice(2), process.env, (l) => console.log(l))
    .then(() => process.exit(0))
    .catch((e: any) => { console.error(`aggregates:rebuild failed: ${e?.message ?? e?.name}`); process.exit(1); });
