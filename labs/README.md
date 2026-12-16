# Labs

Small runnable projects, each testing one idea.

## Conventions

- Node.js + TypeScript, one folder per lab: `labs/NN-name/`.
- `docker compose up` starts everything the lab needs (database, broker).
- Tests show the behavior (for example, a duplicate message is processed once).
- Each lab's README has: the question it answers, how to run it, and results.

### Code layout

Follows the [Fastify testing guide](https://fastify.dev/docs/latest/Guides/Testing/) and its plugin model:

- `src/app.ts` exports `buildApp(options)`, which creates the Fastify instance with no side effects at import time. `src/server.ts` reads and checks the environment, then calls `listen`.
- Routes live in plugins under `src/routes/`, registered with `app.register`.
- Shared clients (`pg` pool, Redis) are plugins wrapped with `fastify-plugin` that decorate the instance and close themselves in `onClose`.
- Configuration comes from environment variables, checked at startup.
- One query goes through `pool.query()`. `pool.connect()` with `release()` is only for queries that must share a connection, such as a transaction.
- From lab 05 on, Postgres access goes through Prisma by default. SQL stays written by hand when it is the subject of the lab (locks, batched writes, `EXPLAIN`).
- Route handlers don't catch errors they can't handle. Fastify logs the error and answers 500; a `catch` that only answers 500 hides the cause.
- `tsc --noEmit` checks types. Node only strips types when it runs `.ts` files; it doesn't check them.
- Node 26 also strips types in files run by `worker_threads` and `piscina`, so a worker can be a `.ts` file with no build step.

### Tests

- `node:test` and `node:assert/strict`, no extra test framework.
- Integration tests with `app.inject()` against the real Postgres and Redis from Compose. Files in `test/`, named `*.test.ts`, run with `npm test`.
- Each test creates its own data (a fresh slug, for example) and doesn't depend on the order tests run in.
- Resources a test opens are closed with `t.after()`, so a failing assert doesn't leave the run hanging.

## Results

Only numbers that came out of an actual run. Next to each number, write:

- the command or script used,
- the machine (CPU, RAM, OS) and whether it ran on Docker Desktop or a VPS,
- how many runs, and whether the number is a median, p95, etc.

## Planned

| Lab | Question | Stack I learn here | Week |
| --- | --- | --- | --- |
| 01-index-and-cache | Why is this query slow, what does an index change, and when does cache-aside help or hurt (stale data, stampede)? | Fastify from scratch (routes, schema validation, plugins, hooks, pino), `pg`, `ioredis` | 1 |
| 02-node-internals | What blocks the event loop, and what do `worker_threads` and `cluster` actually buy me? | Event loop, `worker_threads`, `cluster`, `autocannon` | 2 |
| 03-idempotent-consumer | Scenario: payments recorded in a ledger. How do I process each message once when the broker delivers it more than once? Retry with backoff, then a dead letter queue. And on the API side: how does an `Idempotency-Key` header stop a client retry from creating a duplicate? And when a payment is confirmed, how do I deliver a signed webhook to a receiver that is down? | BullMQ; HMAC signatures; a sender with retry, exponential backoff and jitter | 2 |
| 04-event-ingestion | How do I take in a stream of events without the write path slowing down reads? HTTP endpoint → queue → batched writes to a raw table, and a separate pre-aggregated table for queries. | Fastify, BullMQ, `pg` | 2 |
| 05-saga | Orchestration vs choreography for the same checkout flow: what happens when a step fails halfway? Afterwards, one step goes behind a port with two adapters (Postgres and in-memory): can its rule be tested without a database, and when is that not worth it? | NestJS (modules, DI, providers, controllers, pipes, guards) with Prisma for the orchestrator; Fastify consumers, also with Prisma, for choreography | 3 |
| 06-courier-assignment | Many couriers try to accept the same order at once. How do optimistic locking, pessimistic locking and a Redis lock compare on correctness and throughput? What happens when a Redis lock expires while its holder is paused, and how does a fencing token fix it? | Drizzle for schema and migrations; lock queries written explicitly (`.for('update')`, `version` in the `WHERE`), with the generated SQL logged; `ioredis` for the lock | 3 |
| 07-bff-resilience | How does a BFF keep responding when one downstream service is slow or down, and how do I follow one request across services? | NestJS, timeouts, retry, circuit breaker, OpenTelemetry tracing with Jaeger | 4 (or 5) |
| 08-live-tracking-ui | How should a live tracking screen handle a dropped WebSocket: reconnect with backoff, show stale data honestly, and apply optimistic updates? | WebSocket server and React client | 4 |
| 09-rate-limiting | How do I limit requests per API key, and how do token bucket and sliding window behave under the same load? Return 429 with `Retry-After`. Part 2: a rules engine where each block records which rule fired and why, and false positives are measured on labeled traffic. | Fastify, Redis | 4 |
| 07-bff-resilience, part 2 | What does a service report when it degrades, and when should it page someone? | Prometheus, Grafana, pino logs with the trace id, an SLO and an error budget alert | 5 |
| 11-deployment-strategies | How do rolling, blue/green and canary deploys behave when the new version is broken, and how does a migration stay compatible with both versions at once? | Docker Compose, a reverse proxy, health checks, expand/contract migrations | 5 |
| trpc (outside the syllabus) | What does tRPC check, and when? A field renamed on the server, seen from a typed tRPC client and from a hand-typed REST client. | tRPC with the Fastify adapter, zod | 2 |

If a week runs tight, theory comes first, and a NestJS lab can be done in plain Fastify instead. Lab 06 can use plain `pg` instead of Drizzle.

## NestJS goal

By the end of phase 1, explain without help:

- the request lifecycle: middleware → guard → interceptor (before) → pipe → controller → interceptor (after) → exception filter;
- dependency injection: providers, modules, and the three scopes (default/singleton, request, transient), with when each one makes sense.
