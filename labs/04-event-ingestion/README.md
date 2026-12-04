# Lab 04: Event ingestion

How do I take in a stream of events without the write path slowing down reads?

Part 1 is the naive version: each view is one `INSERT`, and a read counts the raw rows. Part 2 (a queue, batched writes and a pre-aggregated table for reads) is not done yet.

## Run it

```bash
cp .env.example .env
npm install
docker compose up -d --wait   # Postgres on 127.0.0.1:5434, Redis on 127.0.0.1:6381
npm run seed                  # 5M views: 1M for item 42, 4M spread over 10,000 items, last 30 days
npm start                     # API on 127.0.0.1:3000
```

```bash
curl -i -X POST http://127.0.0.1:3000/views -H 'content-type: application/json' -d '{"itemId": 7}'
curl -i http://127.0.0.1:3000/items/42/views
```

## Results

Machine: WSL2 on Windows, AMD Ryzen 5 5500 (6 cores, 12 threads), 7 GB of RAM, Node 26.13.0, Postgres 17 in Docker. All runs on 2026-12-04, with the seed above. Load from `autocannon` on the same machine. 1 run each unless noted, so these show the mechanism and are not benchmarks.

### Counting the raw rows

`EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM views WHERE item_id = 42` (1,000,383 rows):

| Run | Plan | Buffers | Time |
| --- | --- | --- | --- |
| First, cold | Parallel index only scan, 2 workers, 0 heap fetches | 7 hit, 782 read | 114.6 ms |
| Warm, 10 runs | same | 789 hit | 34.9–38.3 ms |
| Warm, parallel workers off, 6 runs | Index only scan | 789 hit | 77.3–82.3 ms |

The index finds the item's entries, but the count still reads every one of them, so the read gets slower as the item gets more views.

### Load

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
