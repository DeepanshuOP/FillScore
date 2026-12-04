# Performance

Measured by the order of 2026-12-03 (fifth), Phase B. Every number on this page comes from the commands below, run on the machine below.
No number from another machine, from production, or from memory is on this page.

## Machine and setup

| Item | Value |
|---|---|
| CPU | 12th Gen Intel Core i5-1235U, 12 threads |
| Memory | 12 GiB |
| OS | Linux 6.18.33.2-microsoft-standard-WSL2 (a laptop, under WSL2) |
| Node | v26.13.1 |
| MongoDB | `mongod` 8.2.6 (the binary mongodb-memory-server caches), one local process on `127.0.0.1:27019`, default settings, no replica set |
| Load tool | autocannon 9.0.0 (MIT). k6 is not installed on this machine. |
| Server | the production build (`npm run build`, `NODE_ENV=production node dist/index.js`), one process, on the same machine as MongoDB and the load tool |
| Data | one synthetic account: 40,000 orders, 100,000 fills, 40,000 order measurements, from a fixed seed, every document `dataSource: 'synthetic-demo'` (`backend/src/perf/perfData.ts`) |

The load tool, the server and the database share one laptop. The numbers show how the routes compare with each other and with their earlier
version on this machine. They are not a capacity figure for production (the hosted service has other CPUs, a network to Atlas and less memory).

Commands (from `backend/`):

```bash
# data (refuses any MongoDB address that is not one local host)
MONGODB_URI=mongodb://127.0.0.1:27019/fillscore_perf npx ts-node perf/seedPerf.ts
# the load tool, outside the repo's dependencies
npm install --prefix ../.work/perf-tools autocannon@9.0.0
# benchmark: a fresh server process for each route, 20 s per run at 10, 50 and 100 connections, after a 3 s warm-up at one connection
bash perf/run-bench.sh baseline 20          # before the changes of B3
BENCH_EXTRA=1 bash perf/run-bench.sh after 20   # after (adds the two routes the changes created)
# query plans
MONGODB_URI=mongodb://127.0.0.1:27019/fillscore_perf node perf/explain.mjs <label>
```

`bench.mjs` records every response time, so p50, p95 and p99 are exact for the run (not read from a histogram). A "server died" row means
the process had exited (V8 reported `JavaScript heap out of memory` at about 2 GB in the log) when the run ended.

## Before and after

"Before" is the code at commit `2a90bc7`. "After" is the same machine, data and commands with the B3 changes. Same 20 s runs. One run each
(a laptop: the run-to-run spread was not measured, so a difference of a few percent means nothing).

| Route | Connections | Before req/s | Before p50 / p95 / p99 ms | After req/s | After p50 / p95 / p99 ms |
|---|---:|---:|---|---:|---|
| fills page 1 | 10 | 2.1 | 4206 / 5573 / 6394 | 29.9 | 326 / 405 / 468 |
| fills page 1 | 50 | 2.4 | 13637 / 19441 / 19964 (15 errors) | 30.1 | 1582 / 2032 / 2347 |
| fills page 1 | 100 | 0.1 | 18887 (one answer) | 27.0 | 3432 / 4480 / 5156 |
| fills page 50 | 10 | 2.0 | 4708 / 6086 / 6464 | 29.7 | 332 / 381 / 426 |
| fills page 50 | 50 | 1.3 | 16164 / 19533 / 19866 | 31.4 | 1536 / 1925 / 2337 |
| fills page 50 | 100 | 0.2 | 18678 / 19906 / 19906 | 30.3 | 3071 / 3990 / 4344 |
| orders-summary, month window | 10 | 0.1 | 16082 / 16501 / 16501 | 2.3 | 3987 / 4688 / 5060 |
| orders-summary, month window | 50 | server died | none | 1.4 | 10345 / 16136 / 16568 |
| orders-summary, month window | 100 | server died | none | 1.0 | 11152 / 18279 / 18840 |
| orders-summary, month + compare | 10 | 0 (no answer in 20 s) | none | 1.2 | 5966 / 7825 / 8096 |
| orders-summary, month + compare | 50 | server died | none | 1.0 | 10536 / 18721 / 19523 |
| orders-summary, month + compare | 100 | server died | none | 0.9 | 11576 / 19315 / 19315 |
| cost-by-day, month window | 10 | 1.6 | 5458 / 7879 / 7892 | 3.8 | 2529 / 2810 / 3458 |
| cost-by-day, month window | 50 | 1.2 | 12400 / 19355 / 19924 | 2.8 | 6949 / 17402 / 19523 |
| cost-by-day, month window | 100 | 0 (no answer) | none | 3.2 | 6074 / 16834 / 19120 |
| score (v2) | 10 | 839.9 | 11.1 / 18.0 / 21.5 | 1443.1 | 6.3 / 10.6 / 13.0 |
| score (v2) | 50 | 997.9 | 48.3 / 66.3 / 77.8 | 1739.8 | 27.9 / 37.8 / 44.4 |
| score (v2) | 100 | 971.5 | 100.5 / 131.3 / 154.6 | 1729.4 | 56.8 / 71.0 / 85.9 |
| orders-summary, whole history | 10 | 0.1 | 14966 (one answer) | 0.5 | 14765 / 19238 / 19238 |
| orders-summary, whole history | 50 and 100 | server died | none | server died | none |
| orders-ledger, whole history | 10 | 0 (no answer in 20 s) | none | 0.1 | 19510 (one answer) |
| orders-ledger, whole history | 50 and 100 | server died | none | server died | none |

New routes (no "before": the old server ignored `limit` and `cursor`):

| Route | Connections | req/s | p50 / p95 / p99 ms |
|---|---:|---:|---|
| fills, cursor page (limit 50) | 10 | 29.0 | 337 / 551 / 630 |
| fills, cursor page (limit 50) | 50 | 27.5 | 1722 / 2253 / 2520 |
| fills, cursor page (limit 50) | 100 | 24.8 | 3331 / 5031 / 14340 |
| orders-ledger, `limit=50` | 10 | 0.4 | 17373 / 19814 / 19814 |
| orders-ledger, `limit=50` | 50 and 100 | no answer in 20 s | none |

The score route moved too, although no code on its path changed (`GET /audit/v2` reads one stored document). The two runs used the same
data and the same commands, so this is the machine's own variation between runs (other processes, CPU clocks); it is not a result of B3.
The ratio was 1.72, 1.74 and 1.78 at the three connection counts, a consistent direction, so the cause is not known (one run each; not
repeated). Treat it as an upper bound on the unexplained difference of this setup, about a factor of 1.7, and read the other
before/after pairs with it in mind: only the changes of 10 times or more (fills pages, windowed summaries staying alive) exceed it.
The backend log of each route is overwritten by the next, so the "server died" rows rest on this run's own output, not on a kept log.

## What the query plans said (`explain("executionStats")`)

From `perf/explain.mjs`, before and after the indexes of B3:

| Query | Before | After |
|---|---|---|
| fills page 1 (account, newest first, limit 50) | `SORT > FETCH > IXSCAN(accountId_1)`: 100,000 keys and documents examined, in-memory sort, 107 ms | `LIMIT > FETCH > IXSCAN(accountId_1_executedAt_-1__id_-1)`: 50 keys, 50 documents, no sort, 1 ms |
| fills page 50 (skip 2,450) | the same scan and sort, 123 ms | `SKIP` over the index: 2,500 keys, 50 documents, 11 ms |
| fills of a month, page 1 | 100,000 examined, 107 ms | 50 examined, 0 ms |
| orders placed in a month | `IXSCAN(...orderId_1)` (the unique key): 40,000 examined for 3,282 returned, 49 ms | `IXSCAN(accountId_1_createdAt_1)`: 3,282 keys and documents, 5 ms |
| fills of 500 orders by id | `IXSCAN(accountId_1)`: 100,000 examined for 1,350 returned, 102 ms | `IXSCAN(accountId_1_orderId_1)`: 1,801 keys, 1,350 documents, 5 ms |
| measurements of 500 orders by id | 2,304 keys examined (the unique key cannot skip exchange and symbol), 5 ms | 951 keys, 4 ms |
| every fill of the account (whole-history summary) | 100,000 keys and documents, 126 ms | the same (no filter to push down), 145 ms |

## What the changes were

1. **Indexes, defined in the models and tested** (`backend/src/models/__tests__/perfIndexes.test.ts` fails if one is removed):
   `trades {accountId, executedAt: -1, _id: -1}` and `{accountId, orderId}`; `orders {accountId, createdAt}`;
   `order_measurements {accountId, orderId}`.
2. **The fills page** (`GET /audit/trades`): sorted by `executedAt` then `_id` (a total order, so the page order no longer depends on how the
   database breaks ties), page data and count in parallel, an optional `cursor` (the `nextCursor` of the answer before; keyset, so a fill is
   never listed twice or skipped when several share one instant), and the coverage count done in the database for real accounts (it read all
   100,000 fills into the server before). Tests: `routes/__tests__/tradesCursor.test.ts`.
3. **Windowed summaries** (`orders-summary`, `orders-ledger`, `cost-by-day`): the database returns only the fills and measurements the window
   (and, when compared, the window before it) can select, and only the measurement fields the figures read. The exact membership rules are
   unchanged because the old in-memory cut still runs on the smaller set (`services/windowedReads.ts`; the 29 window tests with millisecond
   boundaries pass unchanged).
4. **Optional paging of the ledger** (`limit`, `cursor`). It does not make the route faster (see below).

## What limited throughput, and what did not change

- The fills page was limited by reading 100,000 fills into the server for the coverage count and by an in-memory sort. Both are gone: 12 to 24
  times the requests per second at 10 and 50 connections on this machine (29.9 against 2.1 for page 1 at 10 connections; 31.4 against 1.3 for page 50 at 50). Throughput is flat at about 30 req/s from 10 to 100
  connections while p50 grows with the connections (a queue). What caps it was not profiled: one Node process, and the coverage count that
  still scans all 100,000 fills in mongod on every request (below), are both candidates.
- The whole-history order summary and the ledger still read an account's whole history and sum it in JavaScript. With 40,000 orders and
  100,000 fills one answer takes about 15 to 20 s, and 50 requests at once exhaust the 2 GB heap and kill the process. **This did not change.**
  A fix needs the figures summed by the database (an aggregation) or stored; that is a redesign of `orderSummary.ts`, not an index, and it was
  not done in this order. At the size of the demo accounts (a few hundred orders) the routes are fast; the limit matters for an account of this
  size only.
- The ledger with `limit=50` is as slow as without it, because the rows are built for the whole window before the page is cut. The paging
  saves the response's size (one page instead of 40,000 rows), not the server's work.
- The windowed summaries improved from "no answer in 16 s, process dies at 50 connections" to about 1 to 4 req/s (0.9 to 3.8 in the tables) with the process alive, but p95 is still 16 to 19 s at 50 and 100 connections. They
  are still slow in JavaScript (derived, not profiled: 1 divided by 2.3 req/s is about 430 ms per request for 3,282 orders at 10 connections).
  `cost-by-day` (1.6 to 3.8 req/s) changed only by narrowing the measurement read; that is within about the 1.7 factor seen on the unchanged
  score route, so it is not claimed as an improvement.
- The coverage count still examines every fill of the account in the database (235 ms on this data, which holds no `measurement` field). A partial
  index on the stored value would remove that; not done.
- A new index costs writes and storage: two more indexes on `trades` and one each on the other two collections. Indexes build on first
  start-up after a deploy (mongoose `autoIndex`); on a large Atlas collection that happens in the background and is listed for Deepanshu in
  `docs/PROGRESS.md`.
- Not measured: Atlas (network latency to a hosted database), the frontend, the ml-service, any production traffic.
