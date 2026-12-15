# From 17 seconds to 10 requests a second: aggregates for a trade-cost audit

*Draft for Deepanshu to post. Written 2026-12-15. Every number below was measured in this repository on one laptop; the source of each is
`docs/PERFORMANCE.md`, which names the machine, the commands and the date. None of it is a production figure.*

FillScore is an open-source auditor for crypto trades. A user connects a read-only exchange key; FillScore reads their past orders and
fills and measures what each order cost against public market data. One page summarises the whole history: how many orders filled, what
the execution cost was in total and at the median, what unfilled orders cost, and so on.

The first version of that summary was simple and correct. It was also too slow for a large account. This post is about how I made it
fast without making it less correct, and what is still slow.

## The setup, and why it matters

All numbers here come from one machine: a laptop with a 12th-gen Intel Core i5-1235U (12 threads) and 12 GiB of memory, under WSL2, with
Node 26, a local MongoDB 8.2 and the load tool (autocannon 9.0) all on the same machine (`docs/PERFORMANCE.md`, "Machine and setup").

The test account is synthetic: 40,000 orders, 100,000 fills and 40,000 order measurements from a fixed seed. Every document is marked
`synthetic-demo`. The real demo accounts on the site have a few hundred orders, and at that size the old code was fast. The problem
only appears for an account this large.

Because load tool, server and database share one laptop, these numbers compare routes with each other and with their earlier version. They
are not a capacity figure for the hosted service. I also ran unchanged routes in both sessions as a control: they moved by up to about
1.3 times between two runs of identical code, so any change smaller than that means nothing.

## The problem

The summary read every fill and every measurement of the account into the server and added them up in JavaScript on every request. On the
test account, at 10 concurrent connections, the whole-history summary returned **one answer in 17,140 ms** during a 20-second run, and at 50
connections the process ran out of its 2 GB heap and died (`docs/PERFORMANCE.md`, "Order aggregates", measured 2026-12-05).

An earlier round of work had already fixed the easy parts. Compound indexes and keyset pagination took the fills page from 2.1 to 29.9
requests per second at 10 connections (`docs/PERFORMANCE.md`, "Before and after"). The query plans showed why: the old fills query
examined 100,000 documents and sorted in memory; the indexed one examined 50. But the whole-history summary had nothing to push down.
It needs every order by definition, so an index cannot help it.

## The design: one bucket per account and UTC day

The figures on the summary page are all mergeable if you store the right inputs. Counts and sums merge by adding. Medians and the 90th
percentile do not merge from partial medians, so each bucket keeps the per-order values those figures need, and the merge sorts them.

So the new code stores one bucket per account and UTC day of order placement. Each bucket holds the counts by status, the sums of each cost
term, and the per-order values for the medians. A request for a time window merges the buckets of the days inside it
(`backend/src/services/orderAggregates/`, design in `ARCHITECTURE.md`, "Order aggregates").

Three details carried most of the correctness work:

1. **Cut days are computed from raw data.** A window that starts at 13:37 on some day cannot use that day's bucket. The two edge days of a
   window are computed from the raw documents with the same function that builds a bucket, so there is one definition of every figure.
2. **Writers mark days dirty.** A sync or a measurement writes the data first and marks the affected days second. A refresh recomputes a
   marked day and removes the mark only if no newer mark arrived meanwhile. A sweeper picks up marks left behind.
3. **No build, old path.** An account whose aggregates have not been built is answered by the old code, unchanged. That old code is also the
   reference in the tests.

## The test that matters: equal answers

Speed is not the claim. Equality is. A property test builds 40 random accounts from a seeded generator: orders over many days, every status
and type, orders with and without a measurement, orphan fills, writes after the first build. It asks random windows of both paths, cut at a
millisecond, open at one or both ends, empty, with and without a comparison period, and requires equal answers: counts exactly, dollar sums
within 1e-6, medians within 1e-9 relative (`orderAggregates.property.test.ts`, described in `docs/PERFORMANCE.md`).

A test that cannot fail proves nothing, so I switched off the left cut of a window on purpose, and the property test failed. Fixed cases
cover the bugs a review found, such as an order stored after its own measurement.

## The result

Same machine, same data, same commands, 20-second runs, measured on 2026-12-05 (`docs/PERFORMANCE.md`, "Order aggregates"):

| Route | Connections | Before | After |
|---|---:|---|---|
| Summary, whole history | 10 | 0.1 req/s (one answer, 17,140 ms) | 10.6 req/s (p50 888 ms) |
| Summary, whole history | 50 | server died | 11.5 req/s (p50 3,639 ms) |
| Summary, one month | 10 | 1.7 req/s (p50 5,089 ms) | 115.4 req/s (p50 85 ms) |
| Cost by day, one month | 10 | 2.9 req/s (p50 3,061 ms) | 151.1 req/s (p50 63 ms) |

No error or timeout in any "after" run. The month-window summary moved by 68 to 202 times across the three connection counts, and cost by
day by 52 to 57 times; both are far outside the 1.3 times run-to-run spread. Building the aggregates for the test account took 5,687 ms for
40,000 orders in 366 day buckets, as the rebuild command printed in that run.

## What is still slow, and what I did not measure

- **The whole-history summary still grows with the number of orders.** It merges 366 buckets and sorts their per-order values for the
  medians on every request: about 94 ms of server time per request (1 divided by 10.6 req/s, one process; derived, not profiled). At 50 and
  100 connections it is a queue in one Node process, with p99 of 14 to 18 seconds.
- **The orders ledger did not change.** It still builds one row per order for the whole window: one answer in 18.5 s at 10 connections.
- **Writes during a long sync are not visible until it ends.** Marks are flushed when the sync finishes, so readers see the summary from
  before the sync for the days it touched.
- **A day with more than 20,000 orders** is stored in parts, and a reader could see half-replaced parts during a refresh. No account here
  has such a day; it is not handled.
- **Not measured:** the hosted database (network latency to Atlas), the frontend, and any production traffic. Equality on the 40,000-order
  lab account was not spot-checked beyond the property test.

## What I took from it

Indexes fix queries that read too much. They do nothing for a query whose answer depends on everything. For that you change what is
stored: precompute the inputs of each figure, keep them mergeable, and keep the slow path as the reference the fast path is tested against.
The work was less in the aggregation than in the edges: cut days, late writes, and a build that is replaced while it is being read.

The code, the benchmark harness and the full tables are in the repository (`backend/perf/`, `docs/PERFORMANCE.md`).

*FillScore audits past execution. It does not predict prices or give trading advice.*
