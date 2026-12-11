# Case: item view tracking

- Statement: own case, not from the course. A marketplace counts item page views; sellers see views per item by hour and day. Scale: 1 billion events a month. Related lesson: [asynchronous communication](https://fidelissauro.dev/mensageria-eventos-streaming/).
- Date: 2026-12-10
- Time spent: 45 min (timed) + review. A 20-minute guided version at 1 million events a month came first, the same day.

## The problem, in my words

A marketplace needs to count and store item views by day and hour. Sellers can check the views of their own items on a dashboard.

## 1. Requirements

### Functional

- Record an item view and its time.
- A seller checks views for their own items only, by day or hour, over a period.

### Non-functional

- The dashboard may lag a few minutes behind: 5 minutes at most.
- Tracking never takes down or slows down the item page.
- Dashboard query latency: p50 of 100 ms and p99 of 500 ms, to be adjusted after measuring.
- Handle a peak of 10× the average.

### Out of scope

- Unique views.
- Ranking of the most viewed items.
- Bot protection.

## 2. Estimates

All numbers here are estimates.

| Item | Estimate | How |
| --- | --- | --- |
| Writes/s | ~384 events/s, 3,840 events/s at peak | 1B ÷ 2.6M s ≈ 384/s; peak of 10× |
| Reads/s | ~35 queries/s | 200k sellers × 5 dashboard opens a day = 1M queries a day, over 9 business hours (32,400 s) ≈ 31/s, rounded up to 35 |
| Storage per year | ~1.2 TB a year (raw events) | ~100 bytes per event, indexes included × 12B events a year = 1.2 × 10¹² bytes |

## 3. API

Timed version:

```
GET /views/:itemId/view?period=30 => count for the last 30 days
POST /views => writes item_id + event_id to the database and deduplicates
body { event_id, item_id }
Header Idempotency-Key: event_id
```

After the review:

```
POST /views
body { event_id (UUID created in the browser), item_id }
→ 202 Accepted (queued, not written yet)

GET /items/:itemId/views?from=...&to=...&granularity=hour|day
→ 200 [{ hour: "2026-12-10T14:00:00Z", views: 37 }, ...]
```

- `GET` returns a series, not one number: one entry per hour (720 over 30 days) or per day (30), each keyed by the start of the period as an ISO 8601 timestamp in UTC.
- `GET` answers only if the item belongs to the signed-in seller (403 otherwise).
- `POST` returns 202 because it only queues; nothing is in the database yet.
- `Idempotency-Key` is gone: it repeated the `event_id` from the body. One key is enough.

## 4. Data model

```
views {
    id          primary key
    event_id    unique, created by the browser
    item_id
    viewed_at
}
index on views (item_id, viewed_at)

item_views_hourly {
    item_id
    hour
    views
    primary key (item_id, hour)
}
```

`item_views_hourly` holds only the counts, for the dashboard; raw events stay on the ingestion side. A 30-day hourly query reads 720 rows (30 × 24) instead of one row per view. The daily view sums 24 hours.

## 5. High-level design

Worked out in the review, as text; the diagram was drawn on Dec 11.

![Item view tracking: ingestion and query paths](diagram.png)

Source: [diagram.drawio](diagram.drawio), editable in draw.io.

Ingestion:

```
browser → ingestion API → queue → worker → views + item_views_hourly (one transaction)
```

- browser → API: `sendBeacon` with an `event_id` created in the browser.
- API → queue: validate, enqueue and answer 202 right away, without touching the database.
- queue → worker: batches of up to N events.
- worker → tables: one transaction, `ON CONFLICT (event_id) DO NOTHING` plus `RETURNING`, so only new events are counted.

Query:

```
dashboard → dashboard API → item_views_hourly
```

- The API checks that the item belongs to the seller before querying.

The ingestion API and the dashboard API run as separate services (they can share the code, with two entry points). In one process, an ingestion peak (3,840 req/s, estimate) that saturates the CPU would slow the dashboard (~35 req/s). Separate, each one scales on its own and the dashboard keeps its latency. The cost: two services to deploy and monitor.

## 6. Deep dives

Assumption: a database write takes about 20 ms and a read about 15 ms. I would check this with a load test before deciding.

### Ingestion path

- At 20 ms per commit, one connection does 50 commits/s. Corrected in the review: the worker has a pool, so with 10 connections that is 500 commits/s. One row per commit still can't take the 3,840/s peak.
- So the worker writes in batches, taking events from a queue. Batches of 400 events at 50 commits/s give 20,000 events/s per connection.
- The same worker that writes the batch of raw events also increments `item_views_hourly`, in the same transaction. If anything fails, nothing is written and the batch goes back to the queue for another try. My first idea was a second queue for the counts; dropped, because it adds a piece with no gain.
- Batch redelivered (the worker dies after the commit and before the ack): the raw events hit `ON CONFLICT (event_id) DO NOTHING`. The increment uses only the rows `RETURNING` gave back, the really new ones, grouped by item and hour. On redelivery `RETURNING` gives 0 rows, so the increment is 0. A CTE does both writes in one statement (lab 04, `write-batch.ts`).

### Query path

- Corrected in the review: `COUNT ... GROUP BY hour` on the raw table reads one row per view. A popular item with 1M views in 30 days means reading 1M rows to show 720, on every dashboard open. Lab 04 measured this case at 35–115 ms per query. The 15 ms assumption holds only for items with few views.
- The dashboard reads `item_views_hourly` instead: 720 rows per query, however popular the item is.
- At 15 ms, one connection does about 67 queries/s, against an estimate of 35/s.
- Queries compete with writes on the same database; by the estimates there is still room.

### Serverless at 1B

- In the guided version (1M events a month, ~0.4/s) the ingestion API fit Lambda: the server would sit idle almost all the time, and the browser doesn't wait for the answer, so cold starts don't matter.
- At 1B (~384/s all day) it goes to containers: Lambda charges per call and per run time, and with steady traffic that cost grows with every event, while a container is already paid for.

## 7. Bottlenecks and scaling

Not discussed. Open: raw events grow by ~1.2 TB a year, so how long to keep them and how to drop old ones (for example, partitions by month).

## 8. Failure modes

| Failure | Impact | Mitigation |
| --- | --- | --- |
| Queue down for 5 min | The item page doesn't hang (`sendBeacon` doesn't wait). Events in that window are lost: ~115k at a normal rate (384/s × 300 s, estimate), ~0.01% of the month | Short timeout on enqueue (~100 ms, estimate). If the queue hangs instead of refusing, a 5 s timeout leaves 3,840/s × 5 s ≈ 19k requests open and the API itself goes down (cascading failure); with 100 ms, ~384. A metric for failed enqueues with an alert, since a log alone gets read by no one. The loss fits the "small loss is fine" requirement |
| Postgres down for 5 min | Nothing is lost: the API keeps queueing and the queue holds the events (~115k in 5 min, ~11 MB at 100 bytes each, estimate). Risk: with 3 attempts and 1 s, 2 s and 4 s backoff, a batch reaches the DLQ in ~7 s, so almost every batch from those 5 minutes ends up in the DLQ | Attempts and backoff that cover an outage of minutes, or the worker pauses consuming while the database is down (circuit breaker). Whatever lands in the DLQ is replayed later, safely, thanks to `event_id`. Claude worked this one out in the review |

## 9. What I got wrong

From the guided version and the review, both on Dec 10. This case has no reference solution to compare against.

- **No high-level design.** I went from estimates straight into deep dives and left section 5 empty. In an interview the diagram comes around minute 15 to 20; deep dives go into pieces that are already on the board.
- **Counting raw events on every query.** I kept `COUNT ... GROUP BY hour` over the raw table and assumed 15 ms. For a popular item that reads 1M rows to show 720. I had built the fix, an hourly table, in lab 04, but didn't bring it into the design until asked.
- **Storage off by 1,000.** 100 bytes × 12B events is 1.2 TB, not 1.2 GB. Count the zeros: 10² × 10⁹ = 10¹¹, and 12 × 10¹¹ = 1.2 × 10¹².
- **Units.** 100 ms is 0.1 s, not 0.01 s. And 4K × 100K is 400M events, not 400 MB: write the unit next to every number.
- **Throughput for one connection only.** "20 ms gives 50 commits/s" is per connection. Multiply by the pool size.
- **Who updates the counts.** My first answer was a second queue. The worker that writes the batch already has the events in hand and can update the counts in the same transaction.
- **`RETURNING` on conflict.** I thought a conflicting row comes back in `RETURNING`. It doesn't: only rows actually written come back, and that is what keeps the increment right when a batch is redelivered.
- **Where `event_id` comes from.** I thought it was only needed with a queue. Lab 04 creates it in the route, so a browser resend gets a new id and counts twice. The browser has to create it.
- **Latency targets.** First I didn't want to set one because I couldn't back it with a measurement, then I wrote "maximum", then the median. A target is a choice backed by the requirements, and a percentile (p99) protects the slow end.
- **Requirements left out at 1B.** From the guided version I didn't carry over "a small loss is fine, double counting is not", and I added nothing new for this scale: retention of the raw events, availability of ingestion vs. the dashboard, cost.
- **API.** `GET` returned one number instead of the hourly or daily series, there was no ownership check, `POST` didn't say 202, and `Idempotency-Key` repeated the `event_id`.
- **Not discussed.** Bottlenecks and scaling: retention and partitioning of raw events.
