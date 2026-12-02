# Resilience and idempotency

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1EFv-14DhW-yrSrTw4Y4HCqdmeIucXkX4CVVomWDtUdk/edit?usp=sharing) by Matheus Fidelis
- Matheus Fidelis, [Padrões de Resiliência](https://fidelissauro.dev/resiliencia/)

## In my words

### Resilience, availability and blast radius

Resilience is a system's ability to keep working, fully or in part, even when one piece of it fails.

Availability is the result we measure, and resilience is what keeps that result high. Two ways to measure it:

- By usage (requests): 100% − (errors / total × 100). 40 errors in 1k requests gives 96%.
- By time (uptime): time up / total time. A 43.2k-minute month with 180 minutes down gives 99.58%.

The usage one is fairer with variable traffic, because it measures the impact on whoever was using the system: 40 minutes down at night barely count, at 8 pm they count a lot. The time one is what shows up on status pages and SLAs. Each extra "nine" divides the downtime by 10: 99.9% in a 30-day month allows 43.2 minutes, 99.99% only 4.3.

Blast radius is the size of the damage: how far the failure of that piece spreads. In an architecture review the question is: if X stops, what breaks, what keeps working halfway, and how long does it take to come back?

Example: checkout calls the recommendations service synchronously and with no timeout. Recommendations goes down and payment fails with it, because checkout hangs until the default `fetch` timeout (300 s). To contain it: a short timeout and a fallback (an empty list, or best sellers from the cache), and the purchase goes through.

### Retries, backoff and jitter

Quick review: a retry is trying again when the failure is transient, and only if the operation is idempotent. Backoff is the wait before each new try, to give the service time to recover.

Jitter solves the thundering herd problem. When a service goes down and many clients fail at the same time, with pure exponential backoff they all compute the same wait and come back in the same millisecond. When the service comes back, all the requests land at once and can take it down again. Jitter adds a random amount to that wait to spread the clients out. With full jitter each client waits random(0, backoff).

I measured it with 1,000 clients, a server down from 0 to 300 ms that handles 200 requests per 100 ms, and 6 tries (1 run each). Without jitter the clients came back in waves of 1,000 at the exact backoff instants (100, 300, 700, 1500, 3100 ms), only 200 got through per wave, and the server sat idle between waves: 800 successes, 200 gave up, last success at 3.1 s. With full jitter: 997 successes, the last at 2.2 s.

Gotcha: with full jitter the peak was 2,165 requests in the first 100 ms, because the first random waits are close to 0 and everyone tries several times while the server is still down. Ways out: a minimum wait (equal jitter, backoff/2 + random(0, backoff/2)), a cap on the backoff, and a retry budget (retries at most ~10% of traffic).

Retries multiply across layers: API → orders → payments → gateway, each layer with 3 tries, gives 3 × 3 × 3 = 27 calls to the gateway per user request. So the retry lives in one layer only, close to the failure (payments → external gateway), and the others fail fast. That retry needs an idempotency key and has to fit inside the timeout of the caller above.

### Idempotency keys

An operation is idempotent when doing it once or more gives the same result, with no duplicate effect. The client generates a unique ID for the intent, not for each try, and sends the same ID on every try in the `Idempotency-Key` header. The server stores key → response, and if the key arrives again it returns the stored response without processing again.

I measured it with a charge that takes 600 ms, a client that gives up at 500 ms and retries 50 ms later, up to 4 tries (1 run each). With no key: 4 charges, and the 4th landed after the client had already given up. With a naive check (`if has(key)` → charge → save the key afterwards): 2 charges, because try 2 arrived at 556 ms and the key from try 1 was only saved at 604 ms. The check and the write are separated by an `await`, the same check-then-act race as the lost update in lesson 11. Reserving the key as `in-progress` before charging fixes it: try 2 got a 409 (still processing), try 3 got the stored 201, and there was 1 charge.

In a single Node process that works because there's no `await` between reading and reserving. With 2 replicas each one has its own `Map` and the double charge comes back. The keys have to live in a shared store with an atomic reservation: `SET idem:<key> in-progress NX EX 86400` in Redis, or `INSERT ... ON CONFLICT (key) DO NOTHING RETURNING key` in Postgres (no row back means someone else reserved it). It can't be treated as a cache: with `allkeys-lru` a key can be evicted and the retry charges again. Postgres has the advantage of saving the key in the same transaction as the ledger entry.

### Circuit breaker

It works like a home circuit breaker: when a dependency is down, a mechanism (the circuit breaker) stops calling it and fails right away (fail fast), going to the fallback. There are 3 states:

- Closed: all normal, calls go through and failures are counted.
- Open: the failure limit was passed, no call goes to the dependency and they all fail right away. It stays like this until the cooldown ends.
- Half-open: the cooldown ended, so one test call is let through. If it works, back to closed; otherwise back to open and the cooldown starts again.

Rule: detecting a failure costs at least one timeout.

I measured it with 1 request every 20 ms, a dependency that hangs from 0 to 3000 ms, a 1 s timeout, opening after 5 failures and a 500 ms cooldown (1 run each). Without a breaker, all 248 requests called the dependency and every one during the outage waited 1000 ms. With the breaker, it only opened at 1085 ms, because the first failure only shows up when the timeout of the 0 ms request runs out; by then about 54 requests had already gone out. Once open, it failed right away (0–40 ms on average). The price: the dependency came back at 3000 ms, but the breaker only closed at 3127 ms, so 5 requests that would have worked failed.

Gotcha: a request sent while the breaker was still closed, whose timeout ran out later, reopened the breaker right after half-open (sent at 611 ms, reopened it at 1612 ms). Real libraries (opossum) count only the test requests' results in half-open.

With the breaker open, the answer is a 503 with `Retry-After` (a 500 means a bug on our side), or better, a fallback: a 202 and the charge queued for when the gateway is back (safe because of the idempotency key), or a secondary gateway.

The limit is a rate, not a count: opening after 1 failure lets one network blip take down every payment (flapping), and with 1,000 failures at 50 req/s that's 20 s of everyone waiting for the timeout before it opens. In practice: ≥ 50% errors in a 10 s window, with at least 20 requests.

### Fallback, graceful degradation and backpressure

Fallback: after something went wrong, an alternative path to the same goal.

Graceful degradation: turning off what isn't essential before things break, on purpose.

Backpressure: when more work arrives than the system can handle, telling the sender to slow down.

Examples: a fallback is the secondary gateway when the main one is down, or the charge queued for later. Graceful degradation is keeping PIX and cards on Black Friday and turning off boleto and reports. Backpressure is answering 429/503 when the queue is full instead of queueing forever. A fallback that never runs rots, so it's worth sending a small slice of traffic through it all the time.

Capacity math: workers needed = arrivals per second × time per job. Checkout at 100/s × 20 ms needs 2 workers; reports at 200/s × 40 ms need 8. With 4 workers it needs 10 and has 4, so the queue grows as long as the traffic lasts. The other way to see it: capacity = workers ÷ time per job (4 ÷ 20 ms = 200 checkouts/s).

I measured it with 4 workers and a single FIFO queue for both, for 3 s (1 run each). With no protection, checkout had a p50 of 2177 ms and a p99 of 4310 ms, the same as reports, because it waits behind them in the queue; the queue only drained at 7.4 s. Rejecting new reports when the queue holds 20 or more items, checkout dropped to a p50 of 155 ms with none rejected, and the reports paid for it: 417 rejected, 165 done (~55/s, close to the 2 spare workers ÷ 40 ms = 50/s). The 155 ms are the wait behind up to 20 items: 20 × ~27 ms ÷ 4 workers ≈ 135 ms, plus the checkout's own 20 ms.

To get close to 20 ms: dedicated workers for checkout (bulkhead) or a priority queue. With the bulkhead, leave headroom: with exactly 2 workers checkout runs at 100% and any variation makes the queue grow; with 3 it runs at 67%, and the spare worker does 25 reports/s. The priority queue (BullMQ has `priority`) risks starvation: if high-priority work never stops arriving, low priority never runs.

### Resilience in the data layer: replicas, bulkheads, leases

Read replicas: writes go to the primary and reads spread over the replicas. If the primary goes down, a replica is promoted (failover). The price is eventual consistency: the replica lags a little, and someone who just paid can read "pending".

Cache as a fallback: with the database down, serve the old data from the cache instead of an error (a credit limit from a snapshot taken a few minutes ago). The price is deciding on old data, a risk taken on purpose.

Cells: split the customers across N independent copies of the system (app + database). The cells are not replicas of each other: each one holds only its own customers' data. If one goes down, only its customers suffer. With 10 cells, one down for 30 minutes uses 30 × 10% = 3 minutes of an error budget measured by usage, instead of 30. For the customers in that cell it was the full 30 minutes. Deploys can go cell by cell.

Lease: an operation owns a resource for a set time and has to renew it before it runs out (heartbeat). If the process dies, it stops renewing and the resource is freed for someone else. It fixes the idempotency key stuck in `in-progress` when a process dies, and it's the basis of `SET NX EX` and of distributed locks.

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Short timeout | Fails fast; a dead dependency doesn't hold threads, connections and users | Slow but healthy calls get cut off; needs a number per dependency | Always set one explicitly; size it from the dependency's p99 |
| Retry in one layer only | Transient errors heal without amplification | The other layers fail fast and pass the error up | Close to the failure, usually the call to the external dependency |
| Retries at every layer | Nothing, really | 3 layers × 3 tries = 27 calls on a dependency that is already down | Avoid |
| Full jitter | Spreads clients out; no synchronized waves | Early waits close to 0 hit a server that is still down | Many clients retrying the same dependency |
| Equal jitter or a minimum wait | Spread, plus a floor that gives the server time | Slower first retry | Same, when the first retries come too soon |
| Idempotency key in Postgres | Reserved in the same transaction as the ledger entry | A write per request; a table to clean up | Money, and anything where the key and the effect must commit together |
| Idempotency key in Redis (`SET NX EX`) | Fast; expiry built in | Eviction or a failover can lose a key; separate from the database write | High volume where the effect is not in the same database; `noeviction` required |
| Circuit breaker | Fails fast during an outage; takes load off a recovering dependency | Rejects some requests that would have worked while closing; thresholds to tune | Calls to a dependency that can be down for minutes |
| Fallback | The user still gets an answer | Older data, a pricier vendor, or eventual consistency; a path that rots if never used | There is an acceptable second-best answer |
| Graceful degradation | The essential features stay fast under load | Non-essential features are off | Peaks where demand exceeds capacity |
| Backpressure (reject at the door) | Bounded queue and bounded latency for what is accepted | Rejected work has to be retried by the sender | Any queue that can grow faster than it drains |
| Bulkhead (dedicated workers or cells) | A flood in one part can't reach the other | Idle capacity in each compartment; more pieces to run | Critical work shares resources with heavy, less important work |
| Priority queue | Critical work goes first with shared workers | Starvation of low priority | High priority uses only part of the capacity |

## Where I've seen it

Measured on my machine (AMD Ryzen 5 5500, 6 cores / 12 threads, WSL2, Node 26.13.0) on 2026-12-01 and 2026-12-02, one run each. Every script simulates the client and the server in a single Node process with timers, so these numbers show the mechanism and are not benchmarks.

Retries against a server down from 0 to 300 ms that accepts 200 requests per 100 ms; 1,000 clients, 6 tries, backoff 100 × 2^n ms:

| Policy | Succeeded | Gave up | Total requests | Peak per 100 ms | Last success |
| --- | --- | --- | --- | --- | --- |
| Backoff, no jitter | 800 | 200 | 4,800 | 1,000 | 3,115 ms |
| Backoff with full jitter | 997 | 3 | 4,597 | 2,165 (while still down) | 2,171 ms |

A charge that takes 600 ms, a client that gives up at 500 ms and retries 50 ms later, up to 4 tries:

| Server | Charges on the card |
| --- | --- |
| No key | 4 (the last one after the client gave up) |
| Key checked, then saved after charging | 2 |
| Key reserved as `in-progress` before charging | 1 (the retry got a 409, the next one the stored 201) |

One request every 20 ms for 5 s, a dependency that hangs until 3000 ms, 1 s timeout; the breaker opens after 5 consecutive failures, 500 ms cooldown:

| Setup | Calls to the dependency | Latency during the outage | Breaker opened | Breaker closed |
| --- | --- | --- | --- | --- |
| No breaker | 248 | 1000 ms | — | — |
| Breaker | 150 (~54 before opening, 3 tests, the rest after closing) | 1000 ms until it opened, then 0–40 ms | 1085 ms | 3127 ms |

4 workers, one FIFO queue, for 3 s: checkout 100/s × 20 ms, reports 200/s × 40 ms:

| Setup | Checkout p50 / p99 | Reports done / rejected | Queue drained at |
| --- | --- | --- | --- |
| No protection | 2177 / 4310 ms | 585 / 0 | 7389 ms |
| Reject reports when the queue holds ≥ 20 | 155 / 185 ms | 165 / 417 | ~3.1 s |

## Self-check

- What is the difference between resilience and availability? When is measuring by requests fairer than by uptime?
- How many minutes a month does 99.9% allow? And 99.99%?
- What is blast radius, and how do a timeout and a fallback shrink it in the checkout → recommendations example?
- Why does pure exponential backoff cause a thundering herd, and what does jitter change? What is the catch with full jitter?
- Three layers each retry 3 times and the bottom dependency is down. How many calls reach it, and where should the retry live?
- Why does checking the idempotency key and saving it after the work still charge twice? How do you reserve a key atomically in Redis and in Postgres?
- Why can't idempotency keys live in a cache with `allkeys-lru`?
- Walk through the circuit breaker states. Why did it take ~1 s to open, and what does it cost when the dependency comes back?
- Why open on a failure rate with a minimum volume instead of a fixed count?
- What should a service answer while its breaker is open?
- Fallback, graceful degradation and backpressure: when does each one kick in?
- 4 workers, 100 checkouts/s at 20 ms and 200 reports/s at 40 ms. How many workers are needed? What happens to checkout latency with one FIFO queue?
- How do a bulkhead and a priority queue get checkout back to ~20 ms, and what is the risk of each?
- 10 cells, one down for 30 minutes. How much of the monthly error budget is used, measured by requests? Who still suffers the full 30 minutes?
- What is a lease, and which problem from idempotency keys does it solve?

## Open questions

- Contractual fallback: a backup vendor that costs more per call (the article's example is about 3× the price), used only while the main one is down. How do you cap that cost during a long outage?
- Backpressure tied to the error budget: reduce intake when the budget is close to running out. How is that wired in practice, and can a service mesh do it without app code?
- How short can a circuit breaker's test timeout be in half-open, so a test against a dead dependency doesn't take a full timeout?
- Retry budgets: how do clients share "retries ≤ 10% of traffic" across many instances?
- Timeout types from the article (connect, read/write, idle): which ones does Node's `fetch` (undici) expose, and what are their defaults? Lesson 12 only measured `headersTimeout`.
- Health checks and load balancers (lesson 7), rate limiting (lesson 8, lab 09), sharding by customer (lesson 16) and leases in practice (distributed locks, Dec 7) are covered later.
