# Status

Last updated: 2026-12-16

## Done

- Repo created with layout, README, working method (`CLAUDE.md`) and templates. First commit on 2026-11-06.
- Plan set: phase 1 (Nov 9 – Dec 11, moved to Dec 16 on Nov 19, to Dec 21 on Nov 23 and to Dec 28 on Nov 25 and to Dec 30 on Nov 27 and to Dec 31 on Dec 3 and to Jan 4 on Dec 4 and to Jan 5 on Dec 7 and to Jan 6 on Dec 8 and to Jan 7 on Dec 9 and to Jan 8 on Dec 10 and to Jan 11 on Dec 14, then back to Jan 7 the same day, with two labs going to phase 2) follows the course lesson order in weeks 1–4, then week 5 for mock interviews, catch-up, and lessons 28 and 22; phase 2 (Mar 19 – 31, 2027) covers the remaining lessons and the labs of those two in one block. See the README.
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

- Lesson 11 done on Nov 16: [concurrency and parallelism](../notes/11-concurrency-and-parallelism.md), in 6 blocks with measurements: thread count of a Node process, I/O vs CPU work under `Promise.all`, a lost update on an in-memory counter and in Postgres, fixed with an atomic conditional update, `SELECT ... FOR UPDATE` and a `version` column, an in-memory mutex and semaphore, and a deadlock caught by Postgres.
- Lab 02 started on Nov 16: Fastify app with `GET /health` and a CPU-bound `GET /cpu`. Under `autocannon` (10 connections) `/cpu` served 5 req/s and `/health` waited 5.4 s, more than the 2 s predicted. Over a reused keep-alive connection `/health` took 1.2–3.1 s, and over a new connection 4.9–5.4 s (3 runs): a new connection waits an extra event loop turn to be accepted.

- Lesson 12 started on Nov 17: [synchronous communication](../notes/12-synchronous-communication.md), blocks 1–4. In a chain of three local services with a 300 ms tail, latency added up to 305–337 ms (3 runs). With the tail service hung and no explicit timeout, the request failed only after 300.8 s, which is the default `headersTimeout` of Node's `fetch` (1 run). With explicit timeouts (800 ms and 1200 ms), it failed in 825 ms with a 502, after a fix to check `res.ok`. With a 500 ms client timeout and 3 tries against a 1 s handler, `POST` created 3 orders and `PUT` left 1 (1 run each). Also covered: REST, polling vs webhooks, gRPC and protobuf.

- Lesson 12 done on Nov 18: WebSockets (upgrade with `101`; with two instances a message did not cross to the other instance's client, and stopping an instance dropped all its clients at once) and GraphQL (N+1: 51 queries for 50 orders and 1,001 for 1,000, down to 2 with DataLoader). gRPC reviewed. The [note](../notes/12-synchronous-communication.md) is finished; the GraphQL part of "In my words" was written by Claude at my request.
- Lab 02 done on Nov 18: `/cpu-worker` (new worker per request), `/cpu-pool` (`piscina`), `cluster` and `UV_THREADPOOL_SIZE`, 5 tests and a [README](../labs/02-node-internals/README.md). Same session, `autocannon` with 10 connections and `ms=200`: one process 4.91 req/s with `/health` at 5.43 s; `cluster` with 4 processes 19.61 req/s and 1.25 s; new worker per request 38.9 req/s and 23 ms; `piscina` with `minThreads: 10` 49 req/s and 12 ms. With default settings the pool gave 41.3 req/s, because `idleTimeout` is 0 and threads above the minimum died between requests. `pbkdf2` with 8 connections: 30.3 req/s with a libuv pool of 4, 46.5 with 8 (6 physical cores).
- Lesson 13 started on Nov 18: [asynchronous communication](../notes/13-asynchronous-communication.md), blocks 1–3. Redis Streams labs: one event to a topic gave 1 email with three replicas in one consumer group and 3 with one group per replica; a consumer that died after the work and before the ack sent the email twice, and one that acked first sent none (1 run each).

- Lesson 13 done on Nov 19: blocks 4–6. Retries in an in-memory queue: immediate retry to the head tried the broken message 4,489 times in 5 s and the message behind it never ran; with 4 tries and 100/200/400 ms backoff, it ran at 7 ms and the broken one reached the DLQ at 706 ms. Kafka (`apache/kafka:4.1.0`, `kafkajs`): 3 partitions and 5 consumers gave 3 working and 2 idle; stopping one paused every partition for about 7 s (eager rebalance); replay with a new group and with an offset reset. RabbitMQ topic exchange routing checked against 4 routing keys. MQTT and batch vs streaming without a lab. The [note](../notes/13-asynchronous-communication.md) is finished; the article was not read (its extra topics are in the note's open questions). 1 run each.

- tRPC done on Nov 23 (outside the syllabus, reduced pace): [note](../notes/trpc.md) in 4 blocks and a [lab](../labs/trpc/README.md). Errors map to HTTP status (404, 400 from zod, 405 for a mutation over `GET`); with `NODE_ENV` unset, error responses carried a stack with local paths. Renaming `name` to `fullName` on the server: `tsc` flagged the tRPC client twice and the hand-typed REST client not at all; at runtime both printed `undefined`, and the tRPC create failed with 400 (1 run each). Five tests, each seen failing with its fix turned off.

- Node fundamentals done on Nov 30, after a week off for the arm: [note](../notes/node-promises-and-events.md) in 4 blocks (promise states and the microtask queue, `async`/`await` errors, `Promise.all` vs `allSettled` vs `race` vs `any`, `EventEmitter`). Measured with small scripts (1 run each): `setTimeout(0)` ran after a `.then`; a call without `await` skipped its `catch` and killed the process with an unhandled rejection; three sleeps of 300/200/100 ms took 601 ms in sequence and 300 ms with `Promise.all`, which rejected at 105 ms while the other calls kept running. First BullMQ contact (6.7.10, with `ioredis` 6.1.0 now a separate install): 3 jobs with no worker stayed waiting; `concurrency: 3` ran 6 jobs of 500 ms in about 1 s. "In my words" for blocks 1, 3 and 4 was written by Claude at my request, from my answers. The lesson 13 article was read too, with nothing to add to the note.

- Lesson 21 started on Dec 1: [resilience and idempotency](../notes/21-resilience-and-idempotency.md), blocks 1–3 (availability metrics and blast radius; retries, backoff and jitter; idempotency keys). Simulated in-process with small Node scripts (1 run each). 1,000 clients against a server down for 300 ms that takes 200 requests per 100 ms, 6 tries: without jitter they came back in waves at the backoff instants and 800 succeeded; with full jitter 997 did, but the first 100 ms saw 2,165 requests while the server was still down. A 600 ms charge with a 500 ms client timeout: 4 charges with no key, 2 with a naive check-then-save key, 1 when the key is reserved as `in-progress` first. "In my words" for blocks 1–3 is written and translated. Lab 03 part 1 not started.

- Lesson 21 finished on Dec 2: blocks 4–6 (circuit breaker; fallback, graceful degradation and backpressure; data layer). The [note](../notes/21-resilience-and-idempotency.md) is finished. The article was not read in full; its extra topics are in the note's open questions.
- Lab 03 part 1 done on Dec 2: ledger in double entry, a naive worker that charged twice after a crash, `processed_messages` in the same transaction, retries with exponential backoff and jitter, a poison message with `UnrecoverableError`, and a DLQ. With the gateway failing 3 times, the payment was recorded on the 4th attempt after 5.6 s; failing on every attempt, it reached the DLQ after the 5th, 9.6 s (1 run each). Same evening: 5 tests, each seen failing with the code it covers changed, and a [README](../labs/03-idempotent-consumer/README.md) with the measured numbers and the known limits. Part 1 is done.
- AWS and serverless done on Dec 2, in concept: [note](../notes/aws-and-serverless.md). Nothing was run on AWS.
- Email sending API case, 20-minute guided version, done on Dec 2: estimates, outbox, status per message, signed webhooks, a cap per customer, and the serverless question. No `design.md` yet; it gets written in the 45-minute version.
- Lab 03 part 2, code done on Dec 3, tests and README still to do. `POST /payments` without a key: a client retry charged the customer twice. With `Idempotency-Key` reserved by `INSERT ... ON CONFLICT DO NOTHING`, the retry got the same `paymentId`, one charge. A repeated key re-enqueues the stored message, so a key reserved without a job in the queue still gets paid; the same key with a different body gets 422. Webhooks signed with HMAC (timestamp in the signed text, event id for deduplication): sending inside the payment job lost the webhook silently; a separate `webhooks` queue retried 5 failures and delivered on the 6th attempt, 19.9 s after the first (1 run).

- Lab 03 part 2 finished on Dec 4: 11 more tests (API with `app.inject`, signature, webhook retry against a receiver on a random port, a payment that takes one attempt while the receiver is down), each seen failing with the code it covers changed, and the [README](../labs/03-idempotent-consumer/README.md) with the measured numbers and known limits. Found on the way: Fastify's default Ajv options silently drop fields that `additionalProperties: false` doesn't allow, and a missing `Idempotency-Key` without `required` gives 500 from the `NOT NULL` key. Reviewed the code first: a real gateway charge sits outside the transaction, so it would be charged twice with the charge first and never with the record first (dual write). Lab 03 is done.
- Lab 04 part 1 on Dec 4: naive `POST /views` (one `INSERT` per event) and `GET /items/:itemId/views` (`count(*)` on the raw table), with 5M seeded rows. The count for an item with 1M views took 114.6 ms cold and about 35 ms warm. Under load, the `GET` gave 138.5 req/s alone and 40.3 req/s next to 50 `POST` connections, because both share the 10-connection `pg` pool. One insert per commit gave 222 req/s; with `synchronous_commit = off` it gave 4,504, so the cost is the WAL flush on every commit (1 run each). The [README](../labs/04-event-ingestion/README.md) has the part 1 numbers. My routes had a `catch` that hid the error, a camelCase column name and a route parameter that didn't match the schema; the two conventions that came out of it are in `labs/README.md`. Throughput math (req/s = concurrency ÷ latency) still trips me: it opens every session until it sticks.
- Dec 7, short day (weekly usage limit): throughput warm-up right (5 × 1000 ÷ 20 ms = 250 jobs/s); review item 1 (`ON CONFLICT DO NOTHING` returns `rowCount` 0, no `SELECT` first) missed again. "Node por baixo" blocks 1–2 in the [note](../notes/node-streams-and-shutdown.md): a 200 MB file read whole peaked at 250 MB RSS, streamed at 70 MB; writing 200 MB into a slow `Writable` while ignoring `write()` returning `false` piled 200 MB in the buffer, and `process.exit` lost all 5,000 events; waiting for `'drain'` kept the buffer at 40 KB.
- Dec 8: "Node por baixo" finished in the [note](../notes/node-streams-and-shutdown.md): a `SIGINT` handler that only logs keeps the process alive; `kill -TERM` without a handler gives exit code 143; `server.close()` on `SIGTERM` let a request in flight finish and refused a new one. Lab 04 part 2 code (1 run each, WSL2): 500 single-row inserts took 11,128 ms on one connection, one 500-row insert 28.6 ms. `POST /views` enqueuing to BullMQ: 5,861 req/s, 8 ms (was 222). `GET` summing `item_views_hourly` (720 rows for item 42, backfilled from 5M rows into 3,069,603 rows in 32.5 s): 4,558 req/s, 1.7 ms (was 138.5). The worker (batches of 500 or 1 s) drained the queue at roughly 7,500–8,000 events/s, read off a per-second queue length. Completed jobs filled Redis to 102 MB until `removeOnComplete`. A crash after the write and before the ack counted 500 views twice; with `event_id UNIQUE` and one statement that sums only the `RETURNING` rows, the redelivery added nothing. On `SIGTERM` the worker writes the partial batch and exits with 0. Tests and README still to do.
- Dec 9: throughput warm-up right in reverse (5,861 req/s × 8 ms ≈ 47 in flight, against 50 `autocannon` connections); review item 1 missed again (guessed `rowCount` is `undefined`; `psql` showed `INSERT 0 0`, and `rows` is what comes back empty with `RETURNING`). Lab 04 part 2 finished: the worker moved into `buildViewWorker` so tests can start one on their own queue, and 5 tests, each seen failing with its fix off. Learned on the way: without `ON CONFLICT DO NOTHING` the `UNIQUE` still blocks the duplicate but throws, so one repeated event fails the whole batch; `worker.close()` waits for active jobs, so it takes up to the 1 s flush interval, and `close(true)` lost the 3 pending events; `Number(null)` is 0, so the `coalesce` alone could not be seen failing. The [README](../labs/04-event-ingestion/README.md) has the part 2 numbers, and the seed now backfills the hourly table. The case did not fit (started at 20:23); it moved to Dec 10.
- Dec 10: throughput warm-up right (concurrency 2, batches of 100 in 200 ms = 1,000 events/s; called the lanes "queues"). Review item 1 half right: no error and `rowCount` 0, but expected `RETURNING` to bring back the conflicting row; `psql` showed `(0 rows)`. Item view tracking case done: the 20-minute guided version at 1M events a month (direct `INSERT` is enough, index `(item_id, viewed_at)`, Lambda for idle traffic) and the timed 45-minute version at 1B, then the review, with [the design and "What I got wrong"](../cases/02-item-view-tracking/design.md). Main gaps: no high-level design before the deep dives, `COUNT` over raw events until asked, storage off by 1,000 (GB vs TB), unit slips. Found on the way: lab 04 creates `event_id` in the route, so a browser resend counts twice. Review item 9 added (orders of magnitude and units).
- Dec 11, short day: throughput warm-up right (8 lanes × 1000 ÷ 40 ms = 200 jobs/s; noted the `pg` pool of 10 is not the limit). Review item 1 missed again (expected `RETURNING` to bring back the existing row), then said in his words that an empty `RETURNING` means the event was already processed. Item view tracking diagram drawn in draw.io (about 30 min, with the text as a guide) and added to [section 5](../cases/02-item-view-tracking/design.md). Lesson 6, locks and lab 06 part 1 not started; moved to the weekend.
- Dec 14, short day: throughput warm-up right (20 lanes against a `pg` pool of 5, 50 ms per job = 100 jobs/s, the pool is the limit). Review item 1 missed again (put the conflicting row in `RETURNING`), then right on a redelivered batch after the explanation. First 15-minute drill, product reviews at 5M writes and 1B page views a month: reached the design, 4 minutes over, with the requirements taking most of the time. Units right; the peak was not computed and the arrows had no labels. The average and total kept on the product row were my idea, but I only said so when asked. Review items 16 (functional vs non-functional) and 17 (large numbers without a calculator) added. Lesson 6 done: [monoliths and microservices](../notes/06-monoliths-and-microservices.md), in 3 blocks without a lab (shared resources and the distributed monolith; latency, availability and consistency costs, with a compensation; where to draw the lines). Locks and lab 06 part 1 not done.
- Dec 15, morning only: throughput warm-up right in reverse (300 jobs/s at 50 ms = 15 lanes), and review item 1 right for the first time. [Optimistic and pessimistic locks](../notes/optimistic-and-pessimistic-locks.md) done, theory with three scripts: a lock held during a 3 s payment (last of 10 buyers at 30.48 s, unrelated page at 3.04 s) vs released before it (3.23 s and 0.04 s), fix written by me, and an optimistic retry loop (55 updates for 10 sales). To review: a `ROLLBACK` doesn't undo a commit, choosing a conditional `UPDATE` by what fits in the `WHERE`, and `UPDATE` syntax (`SET` vs `WHERE`, `IS NULL`).
- Dec 16: 20-minute drill ("continue watching": 2M people, 10 h a month each, position sent every 10 s) finished in time and redone step by step: batched writes, one row per user and video, both read paths. The numbers took 12 of the 20 minutes, with one zero too many and no peak. Review items 21 to 25 added. [Lab 06](../labs/06-courier-assignment) part 1: Drizzle schema, first migration and a naive `POST /orders/:id/accept`; with 10 couriers accepting the same order at once, all 10 got 200. Prisma chosen for lab 05 and as the default from there on.

## Next step

1. Left from Dec 16: distributed locks (theory), then lab 06, fix it (`FOR UPDATE`, optimistic `version`, Redis lock with a fencing token), tests and README. Drill and "break it" are done.
   - Open with a throughput question and 1–2 items from `lessons/review.md` (16, 18, 19 and 21 to 25 haven't been reviewed yet; item 1 needs one more right answer on another day).
   - Lab 04: add the `event_id`-from-the-route gap to the README (the browser should create it), if Bruno agrees.
2. Rescheduled plan below (moved 3 working days on Nov 19, 3 more on Nov 23, 3 more on Nov 25, 1 on Dec 3, 1 on Dec 4, 1 on Dec 7, 1 on Dec 8, 1 on Dec 9 and 1 on Dec 14, no content dropped; Dec 15 to 30 moved 1 more on the evening of Dec 14).
3. Link shortener: the draw.io diagram is done; compare the design with a reference solution in the catch-up. The timed 45-minute version is in the same block.
4. Lab 01: bring it in line with the new layout in `labs/README.md` (routes and clients as Fastify plugins, a `tsconfig.json` and `tsc --noEmit`). Goes to the catch-up.

## Rhythm

Weekdays, about 4h45 of system design a day: theory in the morning, lab or case in the afternoon. Weekends are free; catch-up goes on weekdays. Fridays close the week with the 45-minute case and a review.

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

Rescheduled on Nov 19, no content dropped. On Nov 20, two short topics outside the syllabus were added because job posts ask for them (AWS and serverless in concept, and auth), lab 03 got a payments-with-ledger scenario, and the food delivery case got a geospatial question. On Nov 23, after a few days off, everything moved 3 working days, and on Nov 25 another 3 for more days off. On Nov 27, lessons 28 and 22 got a lab each on Dec 29 and 30, so phase 1 ends on Wed Dec 30; Dec 24 and 25 are holidays. Weekends are not counted on for catch-up any more. On Dec 3 everything from Dec 4 moved 1 working day, so phase 1 ends on Thu Dec 31, with the phase 1 summary last. On Dec 4 everything from Dec 7 moved 1 working day more, so phase 1 ends on Mon Jan 4, the day the AI track was set to start; the whole calendar, AI track included, gets reviewed later. On Dec 7, a short day, everything from Dec 8 moved 1 more working day: phase 1 ends on Tue Jan 5. On Dec 8, lab 04 part 2 took the whole day, so everything from Dec 10 moved 1 more working day: phase 1 ends on Wed Jan 6. On Dec 9 the lab 04 tests and README took the day, so everything from Dec 10 moved 1 more working day: phase 1 ends on Thu Jan 7. On Dec 10, after the first timed case, a 15-minute drill of the first 20 minutes of an interview went into Dec 14, 16 and 18, and Dec 31 became a light day: its catch-up and a redo of the item view tracking case moved to Jan 6, and the last two labs one day later, so phase 1 ends on Fri Jan 8. Lesson 6, locks and lab 06 part 1 were not done on Dec 11 or on the weekend, so on Dec 14 everything moved 1 more working day: phase 1 ends on Mon Jan 11. The drills stay on Dec 14, 16 and 18, and Dec 31 stays a light day. On the evening of Dec 14, with no time on the afternoon of Dec 15, the content of Dec 15 to 30 moved 1 more working day. Jan 4 takes mock 1 and lesson 22, and the architecture write-up joins mock 3 on Jan 6. Lab 07 part 2 and lab 11 go to phase 2, which moves to Mar 19 – 31, so phase 1 ends on Thu Jan 7. These dates are estimates. Labs are numbered by topic, not by the order they are done.

| Day | Content |
| --- | --- |
| Mon Nov 23 | tRPC (outside the syllabus): where it sits next to REST, GraphQL and gRPC, and a small lab with a Fastify adapter and a typed client |
| Tue Nov 24 | No system design study (other work) |
| Wed Nov 25 – Fri Nov 27 | Days off |
| Mon Nov 30 | Node fundamentals (promises, `EventEmitter`); BullMQ first contact; lesson 13 article |
| Tue Dec 1 | Lesson 21, blocks 1–3; the rest and lab 03 part 1 (payments with a ledger: idempotent consumer, retry, backoff, DLQ) moved to Dec 2 |
| Wed Dec 2 | Lesson 21 blocks 4–6; lab 03 part 1; AWS and serverless in concept; email sending API case, 20-min guided version, with "and if it were serverless?". Lab 03 part 2 moved to Dec 3 |
| Thu Dec 3 | Lab 03 part 2, code (`Idempotency-Key` on payments, a signed webhook sender with retry, backoff and jitter); tests, README, lab 04 and the case moved to Dec 4 |
| Fri Dec 4 | Lab 03 part 2 tests and README; lab 04 part 1. Lab 04 part 2 and the item view tracking case (1M, then 1B, with the serverless question) were not done |
| Mon Dec 7 | Warm-up and "Node por baixo" blocks 1–2 (streams, backpressure). Stopped early (weekly usage limit); the rest moved to Dec 8 |
| Tue Dec 8 | "Node por baixo" blocks 3–4 (signals, graceful shutdown); lab 04 part 2 code (queue, batched idempotent worker, hourly table, graceful worker shutdown). Tests, README and the case moved to Dec 9 |
| Wed Dec 9 | Lab 04 part 2 tests and README. The item view tracking case moved to Dec 10 |
| Thu Dec 10 | Item view tracking case (1M, then 1B), with the serverless question at both scales. From Dec 9 |
| Fri Dec 11 | Short day: case 02 diagram. Lesson 6, locks and lab 06 part 1 moved to the weekend, then to Dec 14 |
| Mon Dec 14 | Short day: 20-minute drill (product reviews); lesson 6. Locks and lab 06 part 1 moved to Dec 15 |
| Tue Dec 15 | Morning only: optimistic vs pessimistic locks (from Dec 14). Done |
| Wed Dec 16 | 20-minute drill; lab 06, break it; distributed locks; lab 06, fix it (three strategies compared, fencing token) |
| Thu Dec 17 | Lesson 19 (saga); lab 05, orchestration in NestJS with Prisma; TypeORM in concept, 15 min (how it differs from Prisma and Drizzle) |
| Fri Dec 18 | 20-minute drill; lesson 20 (event sourcing); lab 05, choreography with Fastify and comparison |
| Mon Dec 21 | Lesson 18 (CQRS); food delivery case, with matching a courier by distance (geospatial index) as a question (checkout saga and distributed inventory if time allows) |
| Tue Dec 22 | Lessons 7, 8, 9; auth, 1 h (OAuth2 and OIDC, sessions vs JWT, RBAC); lab 09 (rate limiting), kept small |
| Wed Dec 23 | Lessons 16, 17 |
| Thu Dec 24 – Fri Dec 25 | Holidays |
| Mon Dec 28 | Lessons 14, 23; voting system case, 20-min guided version; hexagonal architecture (ports and adapters), 45 min, applied to one saga step of lab 05 |
| Tue Dec 29 | Lab 08 and live tracking case; start lab 07 |
| Wed Dec 30 | Finish lab 07, with OpenTelemetry tracing (Jaeger); notification system case |
| Thu Dec 31 | Light day: mock 2 if there is time; if not, it moves to Jan 6 or 7 |
| Fri Jan 1 | Holiday |
| Mon Jan 4 | Mock 1; lesson 22 (deployment strategies), theory, brought forward from phase 2 |
| Tue Jan 5 | Lesson 28 (observability), brought forward from phase 2; catch-up: voting system and email API in 45 min, lab 09 part 2 (rules engine, reasons per block, false positives) |
| Wed Jan 6 | Mock 3; architecture write-up of a system I built (kept private); what is left of the catch-up |
| Thu Jan 7 | Catch-up: timed link shortener and comparison with a reference; item view tracking redone from scratch in 45 min, without looking, and compared with the Dec 10 version; lab 01 refactor. From Dec 31. Last, the phase 1 summary and what is left for phase 2 (opens phase 2 if it doesn't fit). Phase 1 ends |

Original plan, kept for reference:

- Week 2 (Nov 16–20), lessons 11, 12, 13, 21: lab 02 (Node internals with `autocannon`), lab 03 (idempotent consumer with BullMQ, plus an `Idempotency-Key` header on the API and a client with retry, exponential backoff and jitter), lab 04 (event ingestion pipeline in Fastify; may spill into the weekend). Cases: email sending API in its 20-minute guided version (control plane and data plane, per-message status, signed webhooks with retries; it replaces the bookstore checkout); item view tracking at 1M events/month (under 1/s, start simple), then 1B.
- Week 3 (Nov 23–27), lessons 6, 18, 19, 20, plus a dedicated block on distributed locks (Tue 24: `SET NX` with TTL, safe release, fencing tokens, Redlock, and when not to use one; lesson 18 moves to Fri 27): lab 05 (saga orchestration in NestJS vs choreography with Fastify; NestJS can fall back to Fastify), lab 06 (courier assignment: optimistic locking, pessimistic locking and a Redis lock compared, reproducing a lock that expires while its holder is paused and fixing it with a fencing token; Drizzle for schema and migrations, lock queries explicit; plain `pg` if the week runs tight). Weekend of Nov 28–29 is catch-up if the week runs late. Cases: distributed checkout with saga; food delivery flash promo, choreography vs orchestration; distributed inventory.
- Week 4 (Nov 30 – Dec 4), lessons in blocks:
  - Day 1: lessons 7, 8, 9 (load balancers, API gateway, BFF); in the afternoon, lab 09 (rate limiting per API key, token bucket vs sliding window, 429 with `Retry-After`), kept small.
  - Day 2: lessons 16, 17 (sharding, replication).
  - Day 3: lessons 14, 23 (performance, capacity planning), and the voting system case in its 20-minute guided version.
  - Days 4–5: lab 08 (live tracking over WebSocket) first and kept short, then lab 07 (NestJS BFF with timeouts, retry, circuit breaker), and the notification system case. If lab 07 runs late, it moves to week 5.
- Week 5 (Dec 7–11): three mock interviews, one per format in the README; the voting system and the email sending API in their 45-minute versions if time allows; catch-up on anything left; a summary of what phase 1 taught me, added to the README.

## Phase 2 (Mar 19 – 31, 2027)

One block of 8 working days: lessons 10, 15, 24, 25, 26 and 27, as labs and cases in this repo, plus two labs from phase 1. See the README.

- [ ] Lab 07 part 2, observability: Prometheus and Grafana metrics, logs carrying the trace id, an SLO and an error budget alert.
- [ ] Lab 11, deployment strategies in Compose behind a proxy: rolling, blue/green, canary, health checks, rollback, expand/contract migrations.

Optional, one day, in the same block:

- [ ] Lab 10, credential vault: store secrets that must be read back (unlike login passwords, which are hashed). Envelope encryption with a key encryption key (KEK) and one data encryption key (DEK) per secret, AES-256-GCM, KEK rotation without re-encrypting every secret, and an append-only audit log of who revealed what. Fake data only.

## Going public (end of week 1, Nov 13–15)

The repo stays unpublished until all of these are done. Then remind Bruno; he decides when to make it public and pin it.

- [x] Notes for lessons 1–5, in his own words.
- [x] Lab 01 (index and cache) runs with `docker compose up`, has tests, and its README has measured numbers with how they were measured.
- [x] Link shortener case: design, diagram and "What I got wrong". Design and "What I got wrong" done on Nov 15; draw.io diagram on Nov 19.
- [ ] Nothing private: no company names, no comparisons with past employers' code.
- [x] Add CPU and RAM to the measured numbers in notes 01 and 02.
- [ ] Bruno reviewed every commit.

## Decisions

- Diagram tool: draw.io. Keep the source (`diagram.drawio`) next to its PNG export (`diagram.png`) in the case folder.
