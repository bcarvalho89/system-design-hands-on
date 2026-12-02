# Lab 03: Idempotent consumer

A BullMQ worker that records payments in a double-entry ledger, used to answer:

1. How does each payment get recorded once when the broker delivers its message more than once?
2. When should a failed message be retried, and when should it go to a dead letter queue (DLQ)?

Part 2 (an `Idempotency-Key` on the API and a signed webhook sender) is not done yet.

## Run it

```bash
cp .env.example .env
npm install
docker compose up -d --wait   # Postgres on 127.0.0.1:5433, Redis on 127.0.0.1:6380
npm run worker                # in one terminal
npm run produce -- 3          # in another: enqueue 3 payments
npm run report                # balances, and payments without exactly 2 entries
npm test
npm run typecheck
```

| Variable | Command | What it does |
| --- | --- | --- |
| `CRASH_AFTER_COMMIT=1` | `npm run worker` | Exits the process after the commit and before the job is acknowledged |
| `GATEWAY_FAILURES=3` | `npm run worker` | The simulated gateway fails on the first 3 attempts |
| `AMOUNT_CENTS=-10000` | `npm run produce` | Enqueues a payment with that amount |

## How it works

- **One transaction.** `INSERT INTO processed_messages ... ON CONFLICT DO NOTHING` runs in the same transaction as the two ledger entries. On a duplicate, the insert affects 0 rows without an error, so the worker checks `rowCount` and skips. Saving the id before the entries, in a separate commit, could lose a payment; saving it after could charge twice.
- **Retry.** 5 attempts, exponential backoff from 1 s, jitter 0.5 (each wait is drawn between half and all of the full delay).
- **Permanent failures.** An invalid amount throws `UnrecoverableError`, so BullMQ does not retry it.
- **DLQ.** BullMQ has no DLQ, so the `failed` handler adds the message to `payments-dlq`. `failed` fires on every failed attempt; `job.finishedOn` is set only on the last one.

## Results

Machine: WSL2 on Windows, AMD Ryzen 5 5500 (6 cores, 12 threads), 7 GB of RAM, Node 26.13.0, Postgres 17 and Redis 8 in Docker. All runs on 2026-12-02, 1 run each, so these show the mechanism and are not benchmarks.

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

## Tests

Each test was seen failing with the code it covers changed. Each one uses its own queue and a 10 ms backoff.

| Test | Change that makes it fail |
| --- | --- |
| A payment is one debit and one credit | Remove the credit insert |
| The same message twice is recorded once | Remove the `rowCount === 0` check |
| Gateway fails 4 times: recorded on the 5th attempt, DLQ empty | `MAX_ATTEMPTS = 4`, or remove the `finishedOn` check |
| Gateway fails 5 times: DLQ with 5 attempts | Remove the `finishedOn` check (the DLQ entry says 1 attempt) |
| Invalid amount: DLQ after 1 attempt | Throw `Error` instead of `UnrecoverableError` |

The duplicate test sends the message as two jobs. The crash itself is checked by hand, as above.

## Known limits

- If the worker dies between the final failure and the DLQ add, the message stays only in BullMQ's `failed` set. The same happens if the add fails: it is logged and not retried.
- `processed_messages` protects against the same `messageId`. Charging the customer again by hand, with a new id, is not caught.
- The gateway is simulated: no real charge happens. A real one would need its own idempotency key, because the charge is outside the database transaction.
- `processed_messages` grows forever; there is no cleanup.
