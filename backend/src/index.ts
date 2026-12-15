import { tracingHandle } from './observability/tracingEntry'; // FIRST: patches http/express/mongodb before they load; a no-op without an OTLP endpoint
import { initSentry } from './observability/sentry';
initSentry(process.env, tracingHandle !== null); // no-op unless SENTRY_DSN is set

import { loadEnv, env } from './config/env';
import { connectDatabase } from './config/database';
import { createApp } from './app';
import { installProcessHandlers } from './observability/processHandlers';
import { logSigningKeyStatus } from './services/signingKey';
import { startResyncScheduler } from './services/resyncScheduler';
import { startBackgroundSync } from './services/syncPipeline';
import { startAggregateSweeper } from './services/orderAggregates/sweeper';
import { startJobWorker } from './jobs/handlers';
import { getSyncStatus } from './services/SyncJobService';
import { binanceGovernor, binanceDataGovernor } from './services/binanceGovernor';
import { mongoPauseStore } from './services/binancePauseStore';

// Validate environment variables early
loadEnv();
installProcessHandlers(); // a missed promise rejection is logged by name, not a reason to drop every account's requests
logSigningKeyStatus(process.env.EVIDENCE_SIGNING_KEY); // one line, never the value

const app = createApp();

const startServer = async () => {
    try {
        await connectDatabase();
        // A 418/429 pause Binance holds survives a restart: read it before anything is sent (design v5 step 8)
        binanceGovernor.attachStore('api.binance.com', mongoPauseStore('api.binance.com'));
        binanceDataGovernor.attachStore('data-api.binance.vision', mongoPauseStore('data-api.binance.vision'));
        await Promise.all([binanceGovernor.restore(), binanceDataGovernor.restore()]);
        app.listen(parseInt(env.PORT, 10), () => {
            console.log(`Listening on port ${env.PORT}`);
        });
        // Scheduled re-sync of stale accounts (M6). RESYNC_ENABLED=false turns it off. It runs only while this instance is awake.
        if (process.env.RESYNC_ENABLED !== 'false' && process.env.NODE_ENV !== 'test') {
            startResyncScheduler(async (id) => startBackgroundSync(id, (await getSyncStatus(id)).lookbackDays));
        }
        // Folds leftover dirty marks of the order aggregates into the stored buckets (phase A, 2026-12-05).
        if (process.env.NODE_ENV !== 'test') startAggregateSweeper();
        // The job worker (C1): runs queued jobs, retries failed ones with backoff and takes over jobs whose worker died (lease ran out).
        if (process.env.NODE_ENV !== 'test') startJobWorker();
    } catch (error) {
        console.error('Server failed to start', error);
        process.exit(1);
    }
};

startServer();
