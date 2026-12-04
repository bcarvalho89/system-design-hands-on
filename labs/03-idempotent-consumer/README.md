# Lab 03: Idempotent consumer

A payments API and a BullMQ worker that records payments in a double-entry ledger, used to answer:

1. How does each payment get recorded once when the broker delivers its message more than once?
2. When should a failed message be retried, and when should it go to a dead letter queue (DLQ)?
3. How does a client retry of `POST /payments` avoid a second charge?
4. How does the merchant learn that a payment was confirmed, when its server may be down, and how does it know the message came from us?

## Run it

```bash
cp .env.example .env
npm install
docker compose up -d --wait   # Postgres on 127.0.0.1:5433, Redis on 127.0.0.1:6380
npm run worker                # in one terminal
npm run produce -- 3          # in another: enqueue 3 payments
npm start                     # API on 127.0.0.1:3000
npm run receiver              # merchant webhook receiver on 127.0.0.1:4000
npm run report                # balances, and payments without exactly 2 entries
npm test
npm run typecheck
```

| Variable | Command | What it does |
| --- | --- | --- |
| `CRASH_AFTER_COMMIT=1` | `npm run worker` | Exits the process after the commit and before the job is acknowledged |
| `GATEWAY_FAILURES=3` | `npm run worker` | The simulated gateway fails on the first 3 attempts |
| `AMOUNT_CENTS=-10000` | `npm run produce` | Enqueues a payment with that amount |

A payment through the API:

```bash
curl -i -X POST http://127.0.0.1:3000/payments \
  -H 'content-type: application/json' -H 'idempotency-key: order-1' \
  -d '{"customerAccount":"customer:ana","merchantAccount":"merchant:pizza","amountCents":10000}'
```

## How it works

- **One transaction.** `INSERT INTO processed_messages ... ON CONFLICT DO NOTHING` runs in the same transaction as the two ledger entries. On a duplicate, the insert affects 0 rows without an error, so the worker checks `rowCount` and skips. Saving the id before the entries, in a separate commit, could lose a payment; saving it after could charge twice.
- **Retry.** 5 attempts, exponential backoff from 1 s, jitter 0.5 (each wait is drawn between half and all of the full delay).
- **Permanent failures.** An invalid amount throws `UnrecoverableError`, so BullMQ does not retry it.
- **DLQ.** BullMQ has no DLQ, so the `failed` handler adds the message to `payments-dlq`. `failed` fires on every failed attempt; `job.finishedOn` is set only on the last one.
- **`Idempotency-Key`.** `POST /payments` requires the header. The API builds a message with a new `messageId` and `paymentId` and tries `INSERT INTO idempotency_keys ... ON CONFLICT DO NOTHING`. If the key was already there, it reads the stored message instead, so a retry gets the same ids. It then enqueues the message, even on a repeat: if the first request died after saving the key and before enqueueing, the retry still gets the payment made. The worker drops the extra job by `messageId`. The same key with a different body gets 422; bodies are compared with `isDeepStrictEqual`, because `jsonb` does not keep key order.
- **Webhooks.** After recording a payment, the worker adds a job to a separate `webhooks` queue, with 8 attempts and exponential backoff from 1 s. A merchant that is down delays only its webhook, not the payment.
- **Signature.** The body is signed with HMAC-SHA256 over `timestamp.body`, with a secret shared with the merchant. The receiver refuses a signature that doesn't match (compared with `timingSafeEqual`) or a timestamp more than 300 s from its clock. The signature proves the body wasn't changed and came from someone with the secret; a copy replayed inside the 300 s still passes, so the receiver also skips an `eventId` it has already seen.

## Results

Machine: WSL2 on Windows, AMD Ryzen 5 5500 (6 cores, 12 threads), 7 GB of RAM, Node 26.13.0, Postgres 17 and Redis 8 in Docker. All runs on 2026-12-02, 1 run each, so these show the mechanism and are not benchmarks.

Parts 1 and 2 ran on the same machine.

### Redelivery after a crash

`CRASH_AFTER_COMMIT=1 npm run worker`, then `npm run worker` again.

| Worker | Ledger entries for the payment |
| --- | --- |
| Without `processed_messages` | 4 (charged twice) |
| With `processed_messages` | 2 (`duplicate, skipped`) |

### Retries and the DLQ

Waits are the differences between the attempt start times in the log, so they include a few milliseconds of processing.

| Scenario | Attempts | Waits (ms) | Total (ms) | Ends in |
| --- | --- | --- | --- | --- |
| `GATEWAY_FAILURES=3` | 4 | 819, 1189, 3628 | 5,636 | ledger |
| `GATEWAY_FAILURES=10` | 5 | 782, 1705, 2810, 4314 | 9,611 | DLQ |
| Negative amount, plain `Error` (before the DLQ existed) | 5 | 950, 1924, 3796, 4416 | 11,086 | `failed` set |
| Negative amount, `UnrecoverableError` | 1 | none | none | DLQ |

With no validation, the negative amount was recorded: the customer gained 10,000 cents, the merchant lost them, and the report found nothing wrong. Double entry keeps the sum at 0, but it does not check business rules.

### Client retry of `POST /payments`

Run on 2026-12-03, 1 run each. Two identical `POST`s, as an app does when the first `202` is lost.

| API | Payment ids | Customer balance (cents) | Ledger entries |
| --- | --- | --- | --- |
| No `Idempotency-Key` | 2 different | -20,000 | 4 (charged twice) |
| With `Idempotency-Key` | the same | -10,000 | 2 (second job `duplicate, skipped`) |

Other cases with the key, against a running API:

| Case | Response | Job |
| --- | --- | --- |
| Key saved, but no job in the queue (the API died before enqueueing) | `202`, payment made | enqueued on the retry |
| Same key, amount changed to 25,000 | `422` | none |
| Same key, same fields in another order | `202`, same id | enqueued, dropped by the worker |
| No header | `400` | none |

### Webhook to a merchant that is down

Run on 2026-12-03, 1 run each. The receiver was down at first.

| Sender | Payment | Webhook |
| --- | --- | --- |
| Inside the payment job, sent only when `recorded` is true | recorded on attempt 1 | attempt 1 failed with `fetch failed`; attempt 2 saw `duplicate, skipped` and didn't send. Lost, with no error |
| Separate `webhooks` queue | recorded on attempt 1 | failed 5 times, delivered on attempt 6, 19.9 s after the first |

Waits between webhook attempts, start to start: 965, 1405, 2509, 5419 and 9630 ms. With jitter 0.5, each falls between half and all of 1, 2, 4, 8 and 16 s.

## Tests

Each test was seen failing with the code it covers changed. Each one uses its own queue and a 10 ms backoff.

| Test | Change that makes it fail |
| --- | --- |
| A payment is one debit and one credit | Remove the credit insert |
| The same message twice is recorded once | Remove the `rowCount === 0` check |
| Gateway fails 4 times: recorded on the 5th attempt, DLQ empty | `MAX_ATTEMPTS = 4`, or remove the `finishedOn` check |
| Gateway fails 5 times: DLQ with 5 attempts | Remove the `finishedOn` check (the DLQ entry says 1 attempt) |
| Invalid amount: DLQ after 1 attempt | Throw `Error` instead of `UnrecoverableError` |
| New key: `202`, a `paymentId`, one job | |
| Same key and body twice: same `paymentId`, two jobs | `reserveMessage` always returns the new message |
| Same key, different body: `422` | Remove the `isDeepStrictEqual` check |
| No `Idempotency-Key`: `400` | Remove the header from `required` (the response is `500`, from the `NOT NULL` on the key) |
| Valid signature accepted | |
| Tampered body refused | `verifyWebhook` returns `true` |
| Accepted at 300 s, refused at 301 s | Remove the time check, or change `>` to `>=` |
| Signature with another secret refused | `verifyWebhook` returns `true` |
| Webhook delivered on the first attempt | |
| Receiver fails 5 times: delivered on the 6th call | Remove `attempts` from `enqueueWebhook` |
| Receiver down: payment takes 1 attempt | Send the webhook inside the payment job |

The duplicate test sends the message as two jobs. The crash itself is checked by hand, as above. The API tests use `app.inject` with no worker, and the webhook tests use a receiver on a random port. The "different body" test changes `amountCents`: an unknown field would not do, because Fastify's default Ajv options remove fields that `additionalProperties: false` doesn't allow, so the body reaches the handler unchanged.

## Known limits

- If the worker dies between the final failure and the DLQ add, the message stays only in BullMQ's `failed` set. The same happens if the add fails: it is logged and not retried.
- `processed_messages` protects against the same `messageId`. Charging the customer again by hand, with a new id, is not caught.
- The gateway is simulated: no real charge happens. The charge runs before the transaction, so a duplicate job would charge a real card twice. Moving it after the commit doesn't help: if the charge then fails, the retry sees the message as processed and never charges. A real gateway needs an idempotency key sent on every attempt (Stripe accepts one), or a `pending` state written first and reconciled with the gateway.
- `processed_messages` and `idempotency_keys` grow forever; there is no cleanup. Keys never expire and are not scoped per customer, so two customers who pick the same key collide.
- If the API dies after saving the key and before enqueueing, the payment waits for the client to retry. An outbox (the message saved in the same transaction as the key, and sent by a separate process) would not depend on the client.
- The webhook worker runs one job at a time, so a slow merchant delays everyone else's webhooks. After 8 failures a webhook stays in BullMQ's `failed` set: there is no webhook DLQ and no alert.
- The receiver keeps seen `eventId`s in memory, so a restart forgets them.
