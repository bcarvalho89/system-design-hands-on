# System Design Hands-On

System design labs: runnable experiments and interview-style case designs, following a 28-lesson syllabus.

- **Labs**: small Node/TypeScript projects, each testing one idea. First the failure (a slow query, a duplicate message, an oversold item), then the fix, with Docker Compose, tests and measured results.
- **Cases**: timed designs (45 minutes) for problems like a link shortener, a checkout saga or a notification system, then a review against a reference and a list of what I got wrong.
- **Notes**: one per lesson, in my own words.

The lessons come from the free material of the [Descomplicando o System Design](https://github.com/bcarvalho89/linuxtips-curso-descomplicando-o-system-design#materiais-de-aula) course (slides and articles by Matheus Fidelis). Phase 1 groups them by theme, so notes keep the course lesson number and can skip numbers. Short topics outside the syllabus, added because job posts ask for them (AWS and serverless in concept and auth on Nov 20, tRPC on Nov 22), show as "–" in the tables.

- **Phase 1** (Nov 9, 2026 – Jan 11, 2027): 5 blocks of about a week. Blocks 1–4 cover 20 lessons; block 5 is for mock interviews, catch-up, and lessons 28 and 22, brought forward from phase 2 (their labs are in phase 2). Moved 3 working days later on Nov 19, 3 more on Nov 23, 3 more on Nov 25, 1 on Dec 3, 1 on Dec 4, 1 on Dec 7, 1 on Dec 8, 1 on Dec 9, 1 on Dec 10, 1 on Dec 14, 1 on Dec 16 and 1 on Dec 17, without dropping content. On Dec 14 the last two labs also went to phase 2. Phase 1 ends on Jan 11.
- **Phase 2** (Mar 24 – Apr 5, 2027): the other 6 lessons and 2 labs (observability and deployment) in one block of 8 working days, as labs and cases in this repo.

## Progress

Status: `todo`, `doing`, `done`. The number is the lesson number in the course order. Each week is a block of about five working days; weekends are off. From week 2 on, the dates are the rescheduled ones.

### Week 1 (Nov 9–13): foundations, data and cache

| # | Topic | Case | Lab | Status |
| --- | --- | --- | --- | --- |
| 1 | [Network protocols](https://fidelissauro.dev/protocolos-de-rede/) ([note](notes/01-network-protocols.md)) | | 01: Fastify from scratch (routes, schema validation, plugins, hooks, pino) | doing |
| 2 | [Storage and I/O](https://fidelissauro.dev/storage/) ([note](notes/02-storage-and-io.md)) | | | done |
| 3 | [CAP, ACID, BASE, PACELC](https://fidelissauro.dev/teorema-cap/) ([note](notes/03-cap-acid-base-pacelc.md)) | [Link shortener](cases/01-link-shortener/design.md) | | doing |
| 4 | [Databases and indexing](https://fidelissauro.dev/databases/) ([note](notes/04-databases-and-indexing.md)) | | 01: indexes with `pg` (slow query, then the index) | done |
| 5 | [Caching](https://fidelissauro.dev/caching/) ([note](notes/05-caching.md)) | | 01: cache-aside with `ioredis` | done |

### Week 2 (Nov 16 – Dec 7): concurrency, communication and idempotency

| # | Topic | Case | Lab | Status |
| --- | --- | --- | --- | --- |
| 11 | [Concurrency and parallelism](https://fidelissauro.dev/concorrencia-paralelismo/) | | 02: Node internals (event loop, blocking, `worker_threads`, `cluster`, measured with `autocannon`) | done |
| 12 | [Synchronous communication](https://fidelissauro.dev/padroes-de-comunicacao-sincronos/) | Email sending API, 20-min guided version: a control plane that accepts and enqueues, a data plane that sends, per-message status, signed webhooks (HMAC) with retries to a customer endpoint that is down | | done |
| – | tRPC (outside the syllabus): end-to-end types without code generation, next to REST, GraphQL and gRPC, and when not to use it ([note](notes/trpc.md)) | | [trpc](labs/trpc/README.md): Fastify adapter and a typed client; change a field on the server and watch the client fail to compile, next to a hand-typed REST client | done |
| – | Node fundamentals (outside the syllabus): promises and the microtask queue, `async`/`await` errors and unhandled rejections, `Promise.all` vs `allSettled`, `EventEmitter`, first BullMQ queue and worker ([note](notes/node-promises-and-events.md)) | | | done |
| 13 | [Asynchronous communication](https://fidelissauro.dev/mensageria-eventos-streaming/) | [Item view tracking](cases/02-item-view-tracking/design.md): 1M events/month, then 1B | [04](labs/04-event-ingestion/README.md): event ingestion pipeline in Fastify (HTTP → queue → batched writes → pre-aggregated read table, kept apart from ingestion) | done |
| 21 | [Resilience and idempotency](https://fidelissauro.dev/resiliencia/) | | [03](labs/03-idempotent-consumer/README.md): payments with a ledger. Idempotent consumer with BullMQ (retry, backoff, DLQ), plus an `Idempotency-Key` header on the API, and a webhook sender that signs each event with HMAC and retries with exponential backoff and jitter against a receiver that is down | done |
| – | AWS and serverless, in concept (outside the syllabus): what I studied mapped to SQS, SNS, Lambda, API Gateway and S3; cold starts, limits, database connections, cost at volume ([note](notes/aws-and-serverless.md)) | Both cases above get an "and if it were serverless?" section | | doing |

### Week 3 (Dec 14–23): services and distributed transactions

| # | Topic | Case | Lab | Status |
| --- | --- | --- | --- | --- |
| 6 | [Monoliths and microservices](https://fidelissauro.dev/monolitos-microservicos/) | | | done |
| 18 | [CQRS](https://fidelissauro.dev/cqrs/) | | | todo |
| 19 | [Saga](https://fidelissauro.dev/saga-pattern/) | Distributed checkout with saga; flash promo for food delivery (choreography vs orchestration) | 05: saga orchestration in NestJS vs choreography with Fastify consumers | todo |
| 20 | [Event sourcing](https://fidelissauro.dev/event-sourcing/) | | | todo |
| – | Locking: optimistic vs pessimistic | Distributed inventory; matching a courier by distance (geospatial index), as a question in the food delivery case | 06: courier assignment, so two couriers never take the same order (Drizzle for schema and migrations, lock queries written explicitly) | doing |
| – | Distributed locks: `SET NX` with TTL, safe release, fencing tokens, Redlock, and when not to use one ([note](notes/distributed-locks.md)) | | 06: a Redis lock compared with both database strategies, reproducing a lock that expires while its holder is paused | doing |

### Week 4 (Dec 28 – Jan 5): scale and the edges

Lessons are grouped in blocks: 7–9 and the rate limiting lab on day 1, 16–17 on day 2, 14 and 23 on day 3, labs and the notification case on days 4–5.

| # | Topic | Case | Lab | Status |
| --- | --- | --- | --- | --- |
| 7 | [Load balancers and reverse proxies](https://fidelissauro.dev/load-balancing/) | | | todo |
| 8 | [API gateway](https://fidelissauro.dev/api-gateway/) | | 09: rate limiting per API key in Fastify with Redis (token bucket vs sliding window, 429 with `Retry-After`), on the day 1 afternoon; part 2, a rules engine where each block records its rule and reason, with false positives measured on labeled traffic | todo |
| – | Auth (outside the syllabus): OAuth2 and OIDC, sessions vs JWT, RBAC, and where auth sits at the gateway | | | todo |
| 9 | [Backend for frontend](https://fidelissauro.dev/bffs/) | Live delivery tracking (frontend) | 08: live tracking screen over WebSocket (reconnect with backoff, stale data, optimistic updates), done first; 07: NestJS BFF with timeouts, retry, a circuit breaker and OpenTelemetry tracing (Jaeger), moves to week 5 if late | todo |
| 16 | [Sharding](https://fidelissauro.dev/sharding/) | | | todo |
| 17 | [Replication](https://fidelissauro.dev/replicacao/) | | | todo |
| 14 | [Performance, capacity and scalability](https://fidelissauro.dev/performance-capacidade-escalabilidade/) | Notification system for millions of users | | todo |
| 23 | [Capacity planning](https://fidelissauro.dev/capacity-planning/) | Voting system, 20-min guided version | | todo |
| – | Hexagonal architecture (outside the syllabus): ports and adapters, how it relates to Clean Architecture, and when not to use it | | 05: one saga step behind a port, with a Postgres and an in-memory adapter | todo |

If a week runs tight, theory comes first. NestJS labs can fall back to plain Fastify.

### Week 5 (Dec 31 – Jan 11): mock interviews, catch-up, observability and deployment theory

| Item | Status |
| --- | --- |
| Mock interview 1: open architecture discussion | todo |
| Mock interview 2: frontend design and architecture | todo |
| Mock interview 3: high-level design with pushback | todo |
| Voting system, 45-min version (if time allows) | todo |
| Email sending API, 45-min version (if time allows) | todo |
| Lesson 28, [observability](https://fidelissauro.dev/observabilidade/) (metrics, logs, tracing, SLOs), brought forward from phase 2 | todo |
| Lesson 22, [deployment strategies](https://fidelissauro.dev/deployment-strategies/) (rolling, blue/green, canary), brought forward from phase 2 | todo |
| Catch-up on anything left from weeks 1–4 | todo |
| Summary of what I learned in phase 1 | todo |

Mock interviews, one per format:

1. Open architecture discussion, 60 min, in English, no whiteboard: clarifying questions, scope, the cost of each choice, and when not to use a tool.
2. Frontend design and architecture, 60 min, in English, no AI: real-time UI, API contracts, BFF.
3. High-level design with pushback, 60 min, in Portuguese: the interviewer pushes failures against the design (messaging, locks, idempotency, concurrency).

### Phase 2 (Mar 24 – Apr 5, 2027): the remaining lessons, as labs and cases in this repo

Lessons 28 (observability) and 22 (deployment strategies) moved to week 5, because job posts ask for them. Their labs stay here.

| # | Topic | Status |
| --- | --- | --- |
| 10 | [Service mesh](https://fidelissauro.dev/service-mesh/) | todo |
| 15 | [The scale cube](https://fidelissauro.dev/cubo-escalabilidade/) | todo |
| 24 | [Load and stress testing](https://fidelissauro.dev/load-testing/) | todo |
| 25 | [Bulkhead](https://fidelissauro.dev/bulkheads/) | todo |
| 26 | [Cell-based architecture](https://fidelissauro.dev/cell-based/) | todo |
| 27 | [Single point of failure](https://fidelissauro.dev/single-point-of-failure/) | todo |
| – | Lab 07 part 2, observability: Prometheus and Grafana metrics, logs carrying the trace id, an SLO and an error budget alert | todo |
| – | Lab 11, deployment strategies in Compose behind a proxy: rolling, blue/green and canary, health checks, rollback, expand/contract migrations | todo |

Current state and next step: [docs/status.md](docs/status.md).

## How I work

Each topic is a short block:

1. **Concept**: the plain idea, an everyday analogy, and a small concrete example (numbers, a step-by-step timeline, a tiny diagram).
2. **Break it**: a lab where things go wrong without the concept (a double charge, an oversold item).
3. **Fix it**: the same lab, fixed.
4. **Check**: 3 to 5 questions, then the note, written in my own words without looking at the sources.
5. **Case**: first a 20-minute guided version, scaled down. Then the 45-minute interview version, covering requirements, estimates, API, data model, high-level design, bottlenecks and failure modes.
6. **Review**: compare with the reference and with a reviewer, then write down what I missed.

Any number in this repo comes from something I ran, and the lab says how it was measured. Estimates in case designs are marked as estimates.

## Layout

```
notes/           one file per lesson, named by lesson number
cases/<case>/    design.md and the diagram (draw.io source + PNG export)
labs/<lab>/      runnable lab: docker-compose.yml, src/, tests, README with results
docs/status.md   what's done and what's next
templates/       starting points for notes and cases
```

## Sources

- Matheus Fidelis, [System Design articles](https://fidelissauro.dev/system-design-sumario/) (Portuguese, free).
- Course material and case statements by Matheus Fidelis, from [msfidelis/linuxtips-curso-descomplicando-o-system-design](https://github.com/msfidelis/linuxtips-curso-descomplicando-o-system-design). Links in this repo point to [my fork](https://github.com/bcarvalho89/linuxtips-curso-descomplicando-o-system-design), so they keep working while I study. The original has no license, so I only link to it and summarize the cases in my own words. No text or diagrams from it are copied here.
- [donnemartin/system-design-primer](https://github.com/donnemartin/system-design-primer).

## License

My own notes, designs and code are under the [MIT License](LICENSE). Linked third-party material keeps its own terms.
