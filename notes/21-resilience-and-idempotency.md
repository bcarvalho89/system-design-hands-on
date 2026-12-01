# Resilience and idempotency

Status: doing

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

### Fallback, graceful degradation and backpressure

### Resilience in the data layer: replicas, bulkheads, leases

## Trade-offs

## Where I've seen it

## Self-check

## Open questions
