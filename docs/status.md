# Status

Last updated: 2026-11-15

## Done

- Repo created with layout, README, working method (`CLAUDE.md`) and templates. First commit on 2026-11-06.
- Plan set: phase 1 (Nov 9 – Dec 11) follows the course lesson order in weeks 1–4, then week 5 for mock interviews and catch-up; phase 2 (from mid-December) covers the remaining lessons, one per week. See the README.
- Lessons 1 and 2 done on Nov 9: [network protocols](../notes/01-network-protocols.md) and [storage and I/O](../notes/02-storage-and-io.md).
- Lab 01 started: [Docker Compose](../labs/01-index-and-cache/docker-compose.yml) with Postgres and Redis, a Fastify `GET /hello` route, the API in a container, and `POST /links` with schema validation.
- Lesson 3 done on Nov 10: [CAP, ACID, BASE, PACELC](../notes/03-cap-acid-base-pacelc.md), with ACID shown in Postgres and the CAP and PACELC choices shown with a Redis replica.
- Case 1, link shortener, 20-minute guided version done on Nov 10: requirements, estimates for the MVP and the data model. The [design](../cases/01-link-shortener/design.md) is still empty; it gets written in the 45-minute version.
- Lab 01: `POST /links` stores a random slug in memory, `GET /:slug` redirects with 302 or returns 404, and pino redacts the `authorization` and `x-api-key` headers.
- Lesson 4 done on Nov 11: databases and indexing, measured in Postgres (full scan vs B-tree, hash, write cost of indexes, GIN with trigrams). The [note](../notes/04-databases-and-indexing.md) was finished on Nov 15; topics 5–8 of "In my words" were drafted by Claude and reviewed by me.
- Lab 01 on Nov 11: links stored in Postgres with `pg` (pool, parameterized queries). With 1M rows and no index on `slug`, the redirect ran at 113 req/s with a p50 of 82 ms. After `PRIMARY KEY (slug)`: 5,197 req/s with a p50 of 1 ms (autocannon, 10 connections, 10 s, one run).
- Lesson 5 done on Nov 13: [caching](../notes/05-caching.md), in 6 blocks with Redis measurements (single `GET` vs primary key lookup, `TTL`, eviction with `noeviction` vs `allkeys-lru`).
- Lab 01 cache-aside on Nov 13: `GET /:slug` reads Redis first, `PATCH /links/:slug` updates then deletes the key, and single-flight cuts a 100-request stampede on a cold key from 100 queries to 1. Six tests with `node:test` and `app.inject`, and a [README](../labs/01-index-and-cache/README.md) with the measured numbers.

- Weekly review on Nov 15: notes 1–5 read again. Topics 5–8 of "In my words" in note 4 were drafted by Claude and reviewed by me.
- Link shortener case on Nov 15, semi-guided and untimed: the [design](../cases/01-link-shortener/design.md) has sections 1–9, with the redirect path and the click path kept apart (queue, batched writes, hourly counts, idempotent updates by `batch_id`). The diagram is text only for now.

## Next step

1. Mon Nov 16: week 2 starts (lesson 11, lab 02).
2. Link shortener: draw the diagram in draw.io (`diagram.drawio` and `diagram.png`) and compare with a reference solution. The timed 45-minute version moves to week 5.
3. Lab 01: bring it in line with the new layout in `labs/README.md` (routes and clients as Fastify plugins, a `tsconfig.json` and `tsc --noEmit`). Moves to week 2 or the week 3 catch-up weekend.

## Rhythm

Weekdays, about 4h45 of system design a day: theory in the morning, lab or case in the afternoon. Weekends are optional catch-up. Fridays close the week with the 45-minute case and a review.

## Week 1 plan (Nov 9–13)

| Day | Lesson | Case | Lab 01 (Fastify, `pg`, `ioredis`) |
| --- | --- | --- | --- |
| Mon 9 | 1. Network protocols; 2. Storage and I/O (quick read) | | Docker Compose with Postgres and Redis; Fastify "hello" |
| Tue 10 | 3. CAP, ACID, BASE, PACELC | Link shortener, 20-min guided version | Fastify routes, schema validation, pino logs |
| Wed 11 | 4. Databases and indexing | | Break: slow query with no index. Fix: add it, compare with `EXPLAIN ANALYZE` |
| Thu 12 | 5. Caching | | Cache-aside with `ioredis`. Break: stale data, stampede. Fix: TTL, invalidation |
| Fri 13 | Weekly review | Link shortener, 45-min version, then "What I got wrong" | Tests and lab 01 README with measured results |

No mock interview in week 1. Adjust as needed, and write the real dates here as things get done.

## Later weeks (summary)

- Week 2 (Nov 16–20), lessons 11, 12, 13, 21: lab 02 (Node internals with `autocannon`), lab 03 (idempotent consumer with BullMQ, plus an `Idempotency-Key` header on the API and a client with retry, exponential backoff and jitter), lab 04 (event ingestion pipeline in Fastify; may spill into the weekend). Cases: email sending API in its 20-minute guided version (control plane and data plane, per-message status, signed webhooks with retries; it replaces the bookstore checkout); item view tracking at 1M events/month (under 1/s, start simple), then 1B.
- Week 3 (Nov 23–27), lessons 6, 18, 19, 20, plus a dedicated block on distributed locks (Tue 24: `SET NX` with TTL, safe release, fencing tokens, Redlock, and when not to use one; lesson 18 moves to Fri 27): lab 05 (saga orchestration in NestJS vs choreography with Fastify; NestJS can fall back to Fastify), lab 06 (courier assignment: optimistic locking, pessimistic locking and a Redis lock compared, reproducing a lock that expires while its holder is paused and fixing it with a fencing token; Drizzle for schema and migrations, lock queries explicit; plain `pg` if the week runs tight). Weekend of Nov 28–29 is catch-up if the week runs late. Cases: distributed checkout with saga; food delivery flash promo, choreography vs orchestration; distributed inventory.
- Week 4 (Nov 30 – Dec 4), lessons in blocks:
  - Day 1: lessons 7, 8, 9 (load balancers, API gateway, BFF); in the afternoon, lab 09 (rate limiting per API key, token bucket vs sliding window, 429 with `Retry-After`), kept small.
  - Day 2: lessons 16, 17 (sharding, replication).
  - Day 3: lessons 14, 23 (performance, capacity planning), and the voting system case in its 20-minute guided version.
  - Days 4–5: lab 08 (live tracking over WebSocket) first and kept short, then lab 07 (NestJS BFF with timeouts, retry, circuit breaker), and the notification system case. If lab 07 runs late, it moves to week 5.
- Week 5 (Dec 7–11): three mock interviews, one per format in the README; the voting system and the email sending API in their 45-minute versions if time allows; catch-up on anything left; a summary of what phase 1 taught me, added to the README.

## Phase 2 (from mid-December)

About one lesson per week (10, 15, 22, 24–28), applied to my own projects. See the README.

Optional, one day, only if phase 1 is done:

- [ ] Lab 10, credential vault: store secrets that must be read back (unlike login passwords, which are hashed). Envelope encryption with a key encryption key (KEK) and one data encryption key (DEK) per secret, AES-256-GCM, KEK rotation without re-encrypting every secret, and an append-only audit log of who revealed what. Fake data only.

## Going public (end of week 1, Nov 13–15)

The repo stays unpublished until all of these are done. Then remind Bruno; he decides when to make it public and pin it.

- [x] Notes for lessons 1–5, in his own words.
- [x] Lab 01 (index and cache) runs with `docker compose up`, has tests, and its README has measured numbers with how they were measured.
- [ ] Link shortener case: design, diagram and "What I got wrong". Design and "What I got wrong" done on Nov 15; the draw.io diagram is missing.
- [ ] Nothing private: no company names, no comparisons with past employers' code.
- [ ] Add CPU and RAM to the measured numbers in notes 01 and 02.
- [ ] Bruno reviewed every commit.

## Decisions

- Diagram tool: draw.io. Keep the source (`diagram.drawio`) next to its PNG export (`diagram.png`) in the case folder.
