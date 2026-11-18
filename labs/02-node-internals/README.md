# Lab 02: Node internals

A small Fastify app used to answer three questions:

1. What happens to every other request when one route holds the main thread with CPU work?
2. What do `worker_threads`, a worker pool and `cluster` each buy, and what do they cost?
3. How does the libuv thread pool (`UV_THREADPOOL_SIZE`) limit work like `crypto.pbkdf2`?

## Run it

```bash
npm install
npm start                       # one process
npm run start:cluster           # WORKERS processes (default 4) sharing port 3000
UV_THREADPOOL_SIZE=8 npm start  # libuv pool of 8 instead of 4
npm test
npm run typecheck
```

## Routes

| Route | What it does |
| --- | --- |
| `GET /health` | Returns `{ ok: true }`. Used to see whether the event loop is free |
| `GET /cpu?ms=200` | Busy loop for `ms` on the main thread |
| `GET /cpu-worker?ms=200` | Same loop in a new `Worker` per request |
| `GET /cpu-pool?ms=200` | Same loop in a `piscina` pool (`minThreads: 10`), created once and destroyed in `onClose` |
| `GET /hash` | `crypto.pbkdf2` with 300,000 iterations of SHA-512 (about 100 ms alone), run on the libuv pool |

The busy loop is `while (Date.now() < end) {}`, so it ends by wall-clock time no matter how much CPU it gets. `pbkdf2` is a fixed amount of work, so it slows down when threads compete for cores.

## Results

Machine: WSL2 on Windows, AMD Ryzen 5 5500 (6 cores, 12 threads), 7 GB of RAM, Node 26.13.0. Load from `autocannon` on the same machine. One run each, so these show the mechanism and are not benchmarks.

Load test for the CPU routes: `npx autocannon -c 10 -d 10 http://127.0.0.1:3000/<route>`, with `time curl -s http://127.0.0.1:3000/health` on a new connection 3 s into the run.

### Main thread vs workers vs cluster

All rows ran on 2026-11-18. `ms=200` in every row.

| Setup | Requests/s (average) | Latency average | `/health` during the load |
| --- | --- | --- | --- |
| `/cpu`, one process | 4.91 | 1,819.82 ms | 5.43 s |
| `/cpu`, `cluster` with 4 processes | 19.61 | 491.5 ms | 1.25 s |
| `/cpu-worker`, new worker per request | 38.9 | 253.8 ms | 23 ms |
| `/cpu-pool`, `piscina` defaults | 41.3 | 239.2 ms | 11 ms |
| `/cpu-pool`, `minThreads: 10` | 49 | 201.17 ms | 12 ms |

Each row matches throughput = requests in flight ÷ latency. With 10 connections and 254 ms per request, 10 ÷ 0.254 s ≈ 39 req/s.

- `cluster` divides the blocking by the number of processes, but each process still blocks. The `/health` request lands on a process with 2 or 3 `/cpu` calls queued, and a new connection waits one more event loop turn to be accepted.
- A new worker per request adds about 50 ms to each request (starting a V8 instance and loading the file).
- In the `app.inject` tests, `/health` next to three CPU calls took 19 to 66 ms for both `/cpu-worker` and `/cpu-pool` (3 runs of each, twice per run), so the tests use a 150 ms limit for the healthy case and 300 ms for the blocked one.
- With `piscina` defaults on this machine the pool keeps 6 threads, and `idleTimeout` is 0, so threads above the minimum exit as soon as they go idle. Between two requests on the same connection the extra 4 threads died and were started again. In a script that called the pool directly with 10 tasks of 200 ms, adding a 1 ms pause between tasks dropped it from 50 to 40.8 req/s (p50 249 ms); `minThreads: 10` brought it back to 50.

### libuv thread pool (2026-11-18)

`npx autocannon -c 8 -d 10 http://127.0.0.1:3000/hash`, one process.

| `UV_THREADPOOL_SIZE` | Requests/s (average) | Latency average | Latency p99 |
| --- | --- | --- | --- |
| 4 (default) | 30.3 | 258.19 ms | 377 ms |
| 8 | 46.5 | 170.04 ms | 221 ms |

With 4 threads, at most 4 hashes run and the other 4 requests wait. On paper that is 4 ÷ 0.1 s = 40 req/s with 200 ms latency, and with 8 threads 80 req/s with 100 ms. Both runs came in lower. With 8 threads there is no queue, so 170 ms is how long one hash takes while 7 others run. On 6 physical cores, some hashes share a core with SMT. Not measured separately: how much comes from SMT, from a lower turbo clock with more cores busy, and from `autocannon` using CPU on the same machine.

## Not done

- Size the pools from `os.availableParallelism()` instead of the load test's connection count.
- Restart a `cluster` worker when it exits.
