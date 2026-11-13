# Lab 01: index and cache

A small link shortener (Fastify, Postgres, Redis) used to answer three questions:

1. Why is a lookup slow with no index, and what does a B-tree change?
2. When does cache-aside help, and by how much?
3. What breaks with a cache (stale data, stampede), and how do you fix it?

## Run it

```bash
docker compose up -d --build
curl -si -X POST localhost:3000/links -H 'content-type: application/json' -d '{"url":"https://example.com"}'
curl -si localhost:3000/<slug>
```

To run the API on the host instead (`node --watch`), copy `.env-example` to `.env`, start only `postgres` and `redis`, and run `npm run dev`.

Tests run against the Postgres and Redis from Compose:

```bash
docker compose up -d postgres redis
npm test
```

## Routes

| Route | What it does |
| --- | --- |
| `POST /links` | Validates the URL (JSON schema) and stores a random slug |
| `GET /:slug` | Cache-aside: Redis first; on a miss, Postgres, then `SET` with a 1-hour TTL. Redirects with 302, or 404 |
| `PATCH /links/:slug` | Updates the URL in Postgres, then deletes the Redis key |

`ORIGIN_DELAY_MS` adds a `pg_sleep` to the miss query, to make the origin slow on purpose and reproduce a stampede. It defaults to 0.

## Results

Machine: WSL2 on Windows, 12 CPUs, 7 GB of RAM. Postgres 17.11 and Redis 8.10.3 in Docker Compose, API run on the host with `node --watch`, Node 26. Load from `autocannon` on the same machine. One run each, so these show the mechanism and are not benchmarks.

### Seed

1M rows plus one fixed slug, `bench`, for the load tests:

```bash
docker compose exec -T postgres psql -U lab -d lab <<'SQL'
INSERT INTO links (slug, url)
  SELECT md5(i::text), 'https://example.com/' || md5(i::text)
  FROM generate_series(1, 1000000) AS i;
INSERT INTO links (slug, url) VALUES ('bench', 'https://example.com/bench');
ANALYZE links;
SQL
```

For the "no index" run, the table was created without the primary key, then `ALTER TABLE links ADD PRIMARY KEY (slug)` was applied for the second run.

### Index (2026-11-11)

`npx autocannon -c 10 -d 10 http://localhost:3000/bench`.

| | No index on `slug` | `PRIMARY KEY (slug)` |
| --- | --- | --- |
| Plan (`EXPLAIN (ANALYZE, BUFFERS)`) | Parallel Seq Scan, 15,385 pages, 27.7 ms | Index Scan, 4 pages, 0.070 ms |
| Latency p50 | 82 ms | 1 ms |
| Latency p99 | 175 ms | 3 ms |
| Requests/s (average) | 113 | 5,197 |

The query got about 400 times faster, but the redirect only about 46 times. Once the index was in place, most of each request's time was HTTP, Fastify, logging and the round trip to Postgres, so the bottleneck moved to the Node process.

### Cache-aside (2026-11-13)

Same table and `autocannon` options, aimed at a slug created through `POST /links`. Both runs in the same session. "No cache" is the code from before Redis was added.

| | No cache (primary key) | Cache-aside, all hits |
| --- | --- | --- |
| Requests/s (average) | 5,049 | 9,045 |
| Latency average | 1.45 ms | 0.61 ms |
| Latency p99 | 3 ms | 2 ms |

About 1.8 times the throughput. On its own, a Redis `GET` was only about 1.6 times faster than the primary key lookup (0.093 ms vs 0.153 ms, 1 client, `redis-benchmark` and `pgbench` inside their containers). Not measured yet: which part of the Node process the cache saves, which would need a profile.

### Stale data

With a key cached, an `UPDATE` run directly in `psql` changed the URL. The next request was a cache hit and still redirected to the old URL, and would until the TTL ran out. Going through `PATCH /links/:slug` (update first, then `DEL`) made the next read a miss with the new URL. Writes that bypass the API still leave stale data, which is why every key keeps a TTL.

### Stampede (2026-11-13)

Cold key, `ORIGIN_DELAY_MS=200`, `npx autocannon -c 100 -a 100` (100 requests at once). Queries counted from the API log.

| | Plain cache-aside | With single-flight |
| --- | --- | --- |
| Cache misses | 100 | 100 |
| Queries to Postgres | 100 | 1 |
| Latency min / p50 / max | 300 / 1,100 / 2,101 ms | 311 / 314 / 320 ms |

With no coalescing, the 100 queries queue on the 10-connection `pg` pool: 10 waves of 200 ms, about 2 seconds for the last one. Single-flight keeps one `Promise` per key in a `Map`, so concurrent misses await the same query. It works per process: with N replicas there can be up to N queries.
