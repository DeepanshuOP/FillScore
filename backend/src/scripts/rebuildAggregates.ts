/** Entry point of `npm run aggregates:rebuild` (see services/orderAggregates/rebuildCli.ts for what it does and refuses). */
import { runRebuild } from '../services/orderAggregates/rebuildCli';

runRebuild(process.argv.slice(2), process.env, (l) => console.log(l))
    .then(() => process.exit(0))
    .catch((e: any) => { console.error(`aggregates:rebuild failed: ${e?.message ?? e?.name}`); process.exit(1); });
