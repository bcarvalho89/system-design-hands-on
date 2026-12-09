# Lab 04: Event ingestion

How do I take in a stream of events without the write path slowing down reads?

Part 1 is the naive version: each view is one `INSERT`, and a read counts the raw rows. Part 2 splits the two paths: `POST /views` only puts the event on a BullMQ queue, a worker writes the events in batches, and `GET` reads a table with one row per item and hour.

## Run it

```bash
cp .env.example .env
npm install
docker compose up -d --wait   # Postgres on 127.0.0.1:5434, Redis on 127.0.0.1:6381
npm run seed                  # 5M views: 1M for item 42, 4M spread over 10,000 items, last 30 days, then the hourly table
npm start                     # API on 127.0.0.1:3000
npm run worker                # in another terminal: drains the queue into Postgres
```

```bash
npm test                      # needs Postgres and Redis up
```

```bash
curl -i -X POST http://127.0.0.1:3000/views -H 'content-type: application/json' -d '{"itemId": 7}'
curl -i http://127.0.0.1:3000/items/42/views
```

## Results

Machine: WSL2 on Windows, AMD Ryzen 5 5500 (6 cores, 12 threads), 7 GB of RAM, Node 26.13.0, Postgres 17 in Docker. Part 1 runs on 2026-12-04, part 2 runs on 2026-12-08, with the seed above. Load from `autocannon` on the same machine. 1 run each unless noted, so these show the mechanism and are not benchmarks.

### Part 1: counting the raw rows

`EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM views WHERE item_id = 42` (1,000,383 rows):

| Run | Plan | Buffers | Time |
| --- | --- | --- | --- |
| First, cold | Parallel index only scan, 2 workers, 0 heap fetches | 7 hit, 782 read | 114.6 ms |
| Warm, 10 runs | same | 789 hit | 34.9–38.3 ms |
| Warm, parallel workers off, 6 runs | Index only scan | 789 hit | 77.3–82.3 ms |

The index finds the item's entries, but the count still reads every one of them, so the read gets slower as the item gets more views.

### Part 1: load

| Load | Route | req/s | Avg latency |
| --- | --- | --- | --- |
| 10 connections, alone | `GET /items/42/views` | 138.5 | 71 ms |
| 50 connections, alone | `POST /views` | 222 | 220 ms |
| 50 + 10 connections, at the same time | `POST /views` | 209 | 237 ms |
| | `GET /items/42/views` | 40.3 | 244 ms |

- Under load, 10 counts ran at once, with 1 to 7 parallel workers in total (`max_parallel_workers` is 8).
- Reads and writes share the `pg` pool, which opens at most 10 connections, so both routes wait in the same line: 60 connections ÷ 249 req/s ≈ 241 ms. The read dropped from 138.5 to 40.3 req/s without getting more expensive.
- Each insert took about 45 ms (10 connections ÷ 222 req/s). With `synchronous_commit = off`, the same `POST` load gave 4,504 req/s and 10.6 ms, so the time goes into flushing the WAL to disk on every commit. The setting was turned back on: with it off, a crash can lose commits the client was already told about.
- 222 inserts/s is below the ~385 events/s average of 1 billion events a month (estimate: 10⁹ ÷ 2.6 million seconds).

### Part 2: one insert per event vs one insert per batch

`scripts/insert-cost.ts`, one connection, 500 events:

| How | Time |
| --- | --- |
| 500 single-row `INSERT`s | 11,128 ms (about 22 ms each) |
| 1 `INSERT` with 500 rows | 28.6 ms |

Each commit waits for the WAL flush, so the batch pays that wait once instead of 500 times. At about 29 ms per batch, one connection could write around 17,000 events/s (estimate: 1000 ÷ 29 × 500).

### Part 2: load

Same `autocannon` settings as part 1. The part 1 numbers in this table come from 2026-12-04, not from the same session.

| Load | Route | Part 1 | Part 2 |
| --- | --- | --- | --- |
| 50 connections, alone | `POST /views` | 222 req/s, 220 ms | 5,861 req/s, 8 ms |
| 10 connections, alone | `GET /items/42/views` | 138.5 req/s, 71 ms | 4,558 req/s, 1.7 ms |

- `POST` only adds a job to Redis. The worker was not running during this load, and 58,663 jobs were left waiting in the queue. The API does not depend on the worker keeping up.
- `GET` sums 720 rows (30 days × 24 hours) for item 42 instead of counting about 1 million. The hourly table was backfilled from the 5M raw rows into 3,069,603 rows in 32.5 s.
- With the worker running (batches of 500, or whatever arrived in 1 s), the queue drained at roughly 7,500–8,000 events/s, read off the queue length once per second. Where the worker spends its time was not measured.
- A view shows up in `GET` only after the worker writes its batch, up to about 1 s later plus any queue lag. That is the price of the split: reads are eventually consistent.

### Part 2: what broke and how it was fixed

| Failure | What happened | Fix |
| --- | --- | --- |
| Completed jobs kept in Redis | Redis grew to 102 MB with completed jobs. With `noeviction`, a full Redis makes `queue.add` fail, so `POST` would start failing | `removeOnComplete: true` (and keep the last 1,000 failed jobs). Redis went back to 3 MB |
| Worker crash after the write, before the ack | The jobs went back to the queue after about 60 s (30 s lock, then the stalled check) and the item counted 500 views twice | `event_id uuid UNIQUE` on `views`, and one statement that inserts the raw rows with `ON CONFLICT (event_id) DO NOTHING` and adds to the hourly table only the rows its `RETURNING` gave back. The redelivery added nothing |
| `SIGTERM` with a partial batch in memory | Exiting right away would leave those jobs active until the stalled check | On `SIGTERM`, `worker.close()` waits for the active jobs, so the partial batch is written, then `pool.end()` and exit 0. It takes up to 1 s, the flush interval |

### Tests

`npm test` runs 5 tests against the Docker Postgres and Redis. Each was seen failing with its fix turned off:

| Test | Fix turned off | Failure seen |
| --- | --- | --- |
| `POST` returns the id of the event it enqueued | response without `eventId` | `undefined` vs the job's id |
| A redelivered batch is counted once | no `ON CONFLICT (event_id) DO NOTHING` | `duplicate key` error on the second write |
| Closing the worker writes the partial batch | `worker.close(true)`, which does not wait | 0 rows instead of 3 |
| `GET` sums the hourly rows | `GET` counting the raw `views` table | 0 instead of 15 |
| `GET` returns 0 for an item with no views | no `coalesce` and no `Number()` | `null` instead of 0 |
