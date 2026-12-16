# System design interview playbook

A one-page routine for a 45-minute design round. Read it before each timed case and each mock. It grew out of the review of the [item view tracking case](../cases/02-item-view-tracking/design.md), where the pieces were known but came out only when asked.

## The 45 minutes

| Minute | Step | Done when |
| --- | --- | --- |
| 0–5 | Requirements | 2–4 functional, 3–5 non-functional, an "out of scope" list |
| 5–10 | Estimates | Writes/s (average and peak), reads/s, storage per year, with the math in one line each |
| 10–15 | API and data model | Endpoints with status codes; tables with keys and the index each query needs |
| 15–20 | **High-level design on the board** | Both paths drawn: write/ingestion and read/query |
| 20–35 | Deep dives | Each piece justified by a number or a requirement |
| 35–45 | Failures and scaling | Each dependency down and each dependency slow; what grows first |

If minute 20 comes and nothing is drawn, stop and draw. Deep dives go into pieces that are already on the board.

Drawing it, in 5 to 8 minutes:

- One box per component and one cylinder per store. The same database drawn twice reads as two databases.
- A short label on every arrow: what travels or what happens (`enqueue 1 event`, `batch of N`, `1 transaction`). Labels show more than boxes.
- Put each label on the arrow where it happens: batching is queue → worker, not API → queue.
- No flowchart diamonds and no schema tables: checks go in an arrow label, the schema stays in the data model step.
- Paths, endpoints and response shapes match the API step.

## Requirements: questions to ask

- **Functional** is what someone does or sees ("the page shows the 5 latest reviews"). **Non-functional** is how well the system does it, with a number ("handles 5× the average at peak"). In doubt, write it down anywhere and move on: a missing requirement costs more than a misplaced one.
- Stop at minute 5, even if the list is incomplete.

Questions that find them:

- **Who uses it, and what does each one do?** One functional requirement per actor and action.
- **How fresh must the read be?** Seconds, minutes, real time. Minutes of lag allow a queue and batching.
- **What is worse, losing data or counting it twice?** It picks at-least-once with dedup, or accepting a small loss.
- **Can this feature slow down or break the main product?** Usually not: then it runs off the main path (fire and forget, async).
- **How long is the data kept?** It drives storage and cleanup.
- **Who may see what?** Ownership checks are a functional requirement.

Say out loud what is out of scope. Cutting scope scores; listing everything costs time.

## Estimates

- **Lost? Follow one person doing one action:** what they do (requirement) → how often a month → everyone, per second → can the database take it (write path) → what must be stored for the screen to load fast (table and read path).
- Before sizing storage, ask: the full history, or only the latest value?
- Per second = per month ÷ 2.6M (seconds in a month). Per day ÷ 86,400 (about 10⁵).
- Shortcut: **1M per month ≈ 0.4/s**, so 1B per month ≈ 400/s. Scale from there.
- Peak = average × a factor you state (for example 10×).
- Storage = bytes per record × records. Guess the record size directly (~100 bytes for a small event, indexes included).
- Shortcut: **K × M = G** and **K × G = T**. 500 bytes = 0.5 KB, so 0.5 K × 5 M = 2.5 GB per month; × 12 = 30 GB per year.
- **Count zeros, don't multiply.** K = 10³, M = 10⁶, G/B = 10⁹, T = 10¹². 100 × 12B = 10² × 12 × 10⁹ = 1.2 × 10¹² = 1.2 TB.
- **ms to s: divide by 1,000.** 100 ms = 0.1 s.
- **Write the unit next to every number.** 400M events is not 400 MB.
- **Little's law, both ways:**
  - throughput = concurrency ÷ latency (10 connections at 20 ms = 500/s)
  - concurrency = throughput × latency (3,840/s waiting 5 s = ~19k requests open)
- Multiply by the number of lanes: connections in the pool, worker concurrency, instances.

Rough rules of thumb for one relational database server, to use only when no number is given. They are orders of magnitude, not measurements, and vary a lot with hardware:

| Operation | Order of magnitude |
| --- | --- |
| One row per commit | thousands per second (each commit waits for the disk flush) |
| Batched writes, many rows per commit | tens of thousands per second |
| Simple indexed reads | tens of thousands per second |

Say "I'd assume X and check it with a load test". Or ask the interviewer.

## Pattern checklist

Walk through this list after the estimates. Each line: what triggers it, the piece, what it costs.

| If… | Then… | Cost |
| --- | --- | --- |
| The read aggregates many rows (counts, sums, per hour) | Pre-aggregate on write into a small read table | Lag; a second write to keep right |
| The read shows an average | Store the sum and the count, updated in the write's transaction; divide on read | An edit or a delete must adjust both |
| Only the latest value matters (position, status, last seen) | One row per key with an upsert (`ON CONFLICT (full key) DO UPDATE`) | No history; a late message can overwrite a newer one |
| Writes/s is above what one row per commit can do | Queue plus batched writes | Lag; a queue to run; redelivery |
| A message can arrive twice (retry, redelivery, client resend) | An id created **at the source** plus a unique key (`ON CONFLICT DO NOTHING`) | Storing the ids |
| A batch also updates a counter | Same transaction; increment only by the rows `RETURNING` gave back | — |
| A request calls several services in sequence | Keep synchronous only the calls whose answer it needs; the rest goes to a queue (outbox) | Availabilities multiply (3 × 99.9% ≈ 99.7%); lag on what is queued |
| Many writers want the same row (stock, seat, coupon) | One conditional `UPDATE` when the whole rule fits in the `WHERE` (`rowCount` 0 = too late); rule in code → `FOR UPDATE` if conflicts are frequent, `version` if rare or a person is thinking | Writers take turns on the row; pessimistic holds a connection while waiting; optimistic retries grow as n²/2 |
| A transaction needs an answer from another service | Commit and release the connection first, then call | A compensation when the call fails |
| A later step fails after an earlier service has committed | Compensation: a new operation that cancels the effect (`reserved` → `released`), plus an expiry on the reservation | Intermediate states visible; compensations must be idempotent |
| A heavy report slows down the main path | Read replica; its own database fed by events if the schema coupling hurts | Lag; one more piece to run |
| Reads and writes have very different traffic | Separate services (same code, two entry points) | Two things to deploy and watch |
| A dependency can be slow, not just down | Short timeout, fail fast | Some requests fail instead of waiting |
| Retries | Backoff with jitter; attempts that cover a realistic outage, or pause consuming (circuit breaker); DLQ for the rest | Delay; a DLQ to replay |
| Traffic is low and spiky | Serverless | Cold starts; database connections per instance |
| Traffic is high and steady | Containers | Paying for idle capacity at night |

## Failure checklist

For each dependency on the board (queue, database, cache, third party):

1. **Down:** what happens to requests arriving now? Lost, waiting in a queue, or an error to the user? How many, in numbers?
2. **Slow:** how many requests pile up? (throughput × timeout)
3. **Recovers:** is the backlog drained without duplicates? What landed in the DLQ, and who replays it?
4. **Who finds out?** A metric with an alert, not just a log.

## Phrases that work

- "I'm assuming X; I'd check it with a load test before committing."
- "I'll start simple: … It breaks when …, so at this scale I add …"
- "The gain is …, the cost is …"
- "Out of scope for now: …. I know it matters because …"
- "This is the write path; this is the read path. They scale apart."
