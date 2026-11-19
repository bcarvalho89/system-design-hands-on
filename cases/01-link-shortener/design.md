# Case: Link shortener

- Statement: [BASICO_ENCURTADOR_DE_LINKS.md](https://github.com/bcarvalho89/linuxtips-curso-descomplicando-o-system-design/blob/main/cases/BASICO_ENCURTADOR_DE_LINKS.md) (Portuguese)
- Level: basic
- Date: 2026-11-15
- Time spent: semi-guided, untimed (one question at a time with Claude). The timed 45-minute version moves to week 5.

## The problem, in short

A small marketing agency wants short links for its clients' local campaigns. Clients create a short link through an API, visitors get redirected to the original URL, and the agency wants daily click counts per link. Load starts small (a few dozen clients, up to a few thousand clicks a day), with a fast redirect, strong consistency on the redirect lookup, and click stats that can lag. The follow-up asks how the design changes at 100, 1,000, 10,000 and 100,000 requests per second.

Read the original for the full requirement list before starting the clock.

## 1. Requirements

### Functional

- Create a short link from a long URL: `POST /api/links`.
- Only authenticated clients create links, with an API key. Every link has an owner.
- Validate the URL: `http` or `https` only.
- Redirect `GET /{slug}` with 302, not 301. A 301 is cached by the browser, so the second click never reaches the server and isn't counted. Campaign links also expire.
- Count clicks per link.
- Query clicks per link and date range: `GET /api/links/{slug}/stats?from=&to=`.

### Non-functional

- Availability of 99.5%: about 3.6 hours down per month, so no multi-region or automatic failover in the MVP.
- Redirect latency under 100 ms at p95.
- Strong consistency on the redirect lookup. Stats are eventually consistent, up to 5 minutes behind.
- Low-cost components.
- Rate limit on link creation per API key, and checks against malicious URLs, so the shortener isn't used for spam.
- Observability: logs, p95 and p99 latency, count of 5xx errors.

### Out of scope

- A dashboard to manage links and view stats.
- Editing and deleting links.
- Custom slugs.
- Unique visitors and detailed analytics (country, device).
- Multi-region and automatic failover.

## 2. Estimates

All numbers are estimates. Assumptions: 5,000 clicks a day in the MVP, 200 B per raw click event, 100 clicks per link created, load spread evenly over the day (MVP peak: half the day's clicks in one hour).

- MVP average: 5,000 / 86,400 s ≈ 0.06 redirects/s. Check: 0.06 × 86,400 ≈ 5,000.
- MVP peak: 2,500 / 3,600 s ≈ 0.7 redirects/s.
- MVP storage: 5,000 × 365 = 1,825,000 events × 200 B ≈ 365 MB/year.
- 100 TPS: 100 × 86,400 = 8.64M events/day; × 365 × 200 B ≈ 631 GB/year. Each step after that is 10 times the one before.

| Load | Redirects/s | Creates/s | Raw events per year | Notes |
| --- | --- | --- | --- | --- |
| MVP | 0.06 avg, 0.7 peak | < 0.01 | ~365 MB | 5k events/day |
| 100 TPS | 100 | 1 | ~631 GB | 8.64M events/day |
| 1,000 TPS | 1,000 | 10 | ~6.3 TB | 86.4M events/day |
| 10,000 TPS | 10,000 | 100 | ~63 TB | 864M events/day |
| 100,000 TPS | 100,000 | 1,000 | ~631 TB | 8.64B events/day |

The storage column is raw click events. From 1,000 TPS on, the raw events leave Postgres (see section 6), and Postgres keeps only links and hourly counts.

## 3. API

| Method and path | Auth | Request | Response |
| --- | --- | --- | --- |
| `POST /api/links` | API key | `{ "url": "https://...", "expireAt": "2026-12-31T23:59:59Z" }` (`expireAt` optional) | `201 { "slug": "aZ3kQ9x", "shortUrl": "https://sho.rt/aZ3kQ9x" }`; `400` invalid URL; `429` rate limit |
| `GET /{slug}` | none | | `302` with `Location`; `404` unknown or expired slug; `503` if the lookup fails |
| `GET /api/links/{slug}/stats?from=&to=` | API key, owner only | dates in `YYYY-MM-DD` | `200 { "days": [{ "day": "2026-11-15", "clicks": 1234 }] }` |

## 4. Data model

Postgres:

```text
client:        id, name, api_key_hash, created_at
link:          slug (PRIMARY KEY), url, client_id, expire_at, created_at
clicks_hourly: link_id/slug, hour, count          PRIMARY KEY (slug, hour)
```

- The redirect looks up by `slug`, so `slug` is the primary key: a B-tree that also enforces uniqueness (note 4).
- The API key is stored as a hash, like a password.
- Stats read `clicks_hourly` and sum by day. A query for a link over a month reads at most 720 rows, no matter how many clicks there were.
- MVP only: a raw `event` table (`id, slug, created_at, ip_hash, user_agent`) with an index on `(slug, created_at)`, written in the redirect. It is replaced by the queue and `clicks_hourly` from 1,000 TPS on.

## 5. High-level design

Two paths, kept apart: the redirect (read, must be fast) and click counting (write, may lag).

```text
Redirect path (synchronous)

Visitor ──GET /{slug}──▶ Load balancer ──▶ API (N stateless instances)
                                             │ 1. Redis GET slug
                                             │ 2. on miss: Postgres, then SET with TTL
                                             │ 3. publish "click" to the queue (short timeout, never blocks)
                                             ◀─ 302 Location: <url>

Click path (asynchronous)

Queue (partitioned by slug) ──▶ Workers (one per partition)
                                  │ batch by 1,000 clicks or 1 s
                                  ├─▶ Postgres: clicks_hourly += n   (same transaction as batch_id)
                                  └─▶ Object storage: raw events, with retention

Stats path

Client ──GET /api/links/{slug}/stats──▶ API ──▶ Postgres: clicks_hourly, summed by day
```

![Link shortener: redirect, click and stats paths](diagram.png)

Source: [diagram.drawio](diagram.drawio), editable in draw.io.

## 6. Deep dives

### 302, not 301

A 301 tells the browser the move is permanent, so it caches it and later clicks never reach the server. Clicks would be undercounted, and an expired link would keep working in that browser. A 302 costs one request per click, which is the point here.

### Slug generation and collisions

Random slug in base62 (`a-z`, `A-Z`, `0-9`). With 7 characters there are 62^7 ≈ 3.5 trillion slugs. At 1,000 creates/s for a year that's about 31.5M links, so a collision is rare but possible. The primary key on `slug` rejects a duplicate, and the API retries with a new slug.

### Cache for the redirect

Cache-aside with Redis, as in lab 01:

- Key TTL = the smaller of a default (1 hour) and the time left until `expire_at`, so a link expiring in 10 minutes leaves the cache in 10 minutes.
- The cached value carries `expire_at` too, and the API checks it on a hit. One comparison guards against a wrong TTL.
- Unknown slugs are cached as "not found" for about 30 seconds (negative caching), so random slugs don't all reach Postgres.
- Single-flight on a miss, so a hot link that falls out of the cache sends one query to Postgres, not hundreds (lab 01).

### Taking the click write out of the redirect

In the MVP the redirect inserts the click in `event`. At 1,000 TPS that's 86.4M rows a day; each insert updates the table and two indexes, the `(slug, created_at)` index lands on a random leaf, and once the indexes outgrow memory the leaves come from disk (note 4). The visitor would wait for all of that. Instead, the API publishes the click to a queue and redirects right away. Workers consume the queue at their own pace. If Postgres slows down, the queue grows, but redirects stay fast; this is fine because stats may lag.

### Batching and pre-aggregation

- Batching: a worker collects up to 1,000 clicks or 1 second, then writes once. 1,000 round trips become 1.
- Pre-aggregation: stats ask for clicks per day per link, so the worker stores counts, not events: `clicks_hourly.count += n`. Hourly instead of daily, so an hourly view can be added later; a day is the sum of 24 rows.
- Raw events go to cheap object storage with a retention period (for example 90 days), so they can be reprocessed if someone later asks for a new breakdown.

### At-least-once delivery and idempotency

A queue delivers each message at least once. If a worker writes a batch and dies before acknowledging it, the batch is delivered again and its clicks would be counted twice. Each batch has a unique `batch_id`, and the worker writes it to `processed_batches` (unique) in the same transaction as the count update. A repeated batch fails on the unique constraint and the whole transaction rolls back, so nothing is added twice (ACID, note 3).

I chose the idempotent version for reliability: the counts are what clients see, and the cost is one extra row and a unique check per batch. The cheaper option is to accept a rare overcount and document it. That's acceptable for marketing stats, but not if clients pay per click.

## 7. Bottlenecks and scaling

| Load | What changes | Why |
| --- | --- | --- |
| MVP | One API instance, one Postgres. Clicks inserted in the redirect. No cache, no queue. | 0.7 requests/s at peak. Lab 01 measured 5,197 req/s for the redirect with the index (autocannon, 10 connections, 10 s, one run). |
| 100 TPS | Add Redis cache-aside for the redirect. Stats still from raw events, with the `(slug, created_at)` index. | Redirect lookups move to memory. 631 GB/year of raw events starts to weigh on stats queries. |
| 1,000 TPS | Queue plus workers. Batched writes into `clicks_hourly`. Raw events leave Postgres for object storage. | 86.4M inserts a day in the redirect would break the 100 ms p95; `COUNT` over billions of rows is too slow. |
| 10,000 TPS | Several API instances behind a load balancer. Redis replicas for reads and failover. More workers. | Above what one instance of the API handles (estimate; to be measured with autocannon). |
| 100,000 TPS | About 30 API instances (100,000 / 5,000 per instance, plus 50% headroom; estimate, not measured). Redis Cluster, since one Redis is around its limit and a single point of failure. Queue split into partitions keyed by slug, one worker per partition. | Keying by slug sends all clicks of a link to the same worker, so two workers never update the same `clicks_hourly` row. |

## 8. Failure modes

| Failure | Impact | Mitigation |
| --- | --- | --- |
| Redis down | Every lookup goes to Postgres. At high load Postgres falls over too, and redirects fail. | Redis replicas with failover. Limit how many requests go to Postgres and fail fast for the rest, so the database stays up. |
| Postgres down for 5 minutes | Cached links still redirect. Uncached links return 503, never 404 (the link may exist). Link creation returns 503 and the client retries. | Cache absorbs most traffic. Clicks keep queuing and are written when Postgres is back. |
| Queue down | If the redirect waited for the queue, redirects would fail. | The redirect never depends on the queue: publish with a short timeout, and on failure redirect anyway and drop the click (or keep it in a local buffer). Fewer stats beats a broken link. Alert on publish failures. |
| Worker dies mid-batch | The batch is delivered again. | Idempotent update with `batch_id` (section 6). |
| Queue backlog grows | Stats fall behind the 5-minute target. | Alert on queue lag; add workers or partitions. |

## 9. What I got wrong

From the guided version (Nov 10) and this session (Nov 15). Not yet compared with a reference solution.

- **Division the wrong way round.** In the guided version I turned 5,000 clicks a day into 20/s, which is the seconds between clicks. Requests per second = events / seconds, then check by multiplying back.
- **Copying numbers.** I calculated 631 GB and wrote 361 GB, and the error carried down every row. I also put storage in the creates column. Write the math in one line and read the row back.
- **Mixing up the scales.** I asked whether 100 TPS was the MVP's 5,000 clicks. 100 per second is about 1,700 times 5,000 per day.
- **Not saying the queue.** I thought of a queue to take the click write out of the redirect, but didn't say it because we hadn't studied it yet, and answered "cache" instead. In an interview, naming the right piece and saying what I don't know yet is worth more than staying quiet. Cache helps reads; a click is a write.
- **Failure modes.** I said a Postgres outage makes the link "invalid"; the right answer is 503 for uncached links, never 404. And "monitor the recovery" for a queue outage misses that the redirect must never wait on the queue: if it does, the queue takes the redirect down with it.
- **Redis at 100,000 TPS.** I thought one Redis was enough. It's around its limit and it's a single point of failure.
- **Requirements I skipped at first.** Who creates links (API key, owner), a separate stats endpoint, a number for how late stats may be, rate limiting and malicious URL checks, observability.
- **Not discussed, filled in afterwards.** Slug generation and collisions.
