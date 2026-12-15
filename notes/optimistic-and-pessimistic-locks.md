# Optimistic and pessimistic locks

Status: done

## Sources

- PostgreSQL docs, [Explicit locking](https://www.postgresql.org/docs/current/explicit-locking.html)
- PostgreSQL docs, [Transaction isolation](https://www.postgresql.org/docs/current/transaction-iso.html)
- First contact in this repo: [Concurrency and parallelism](11-concurrency-and-parallelism.md)

## In my words

### What a lock solves and what it doesn't

A lock protects a row while two people try to change it at the same time: one goes first, the others wait. In Postgres a row lock lives inside the transaction and is released on `COMMIT` or `ROLLBACK`. It doesn't remember or undo anything.

Example: checkout reserves the last unit and commits, then calls the payment service, and the card is refused 3 seconds later. The lock was released at the commit, so it protected only the reservation. Anyone who looks at the product during and after those 3 seconds sees it as sold out, although nobody bought it.

A `ROLLBACK` doesn't help either, because it only discards what hasn't been committed. After the commit, the way out is a compensation: a new `UPDATE` that gives the unit back. It adds to the current value (`qty = qty + 1`) instead of writing the old one, because the stock may have changed in the meantime. It also has to be idempotent, or a repeated "payment refused" message gives back two units. A reservation with a status does that: only the change from `reserved` to `released` returns the unit.

| Problem | Tool |
| --- | --- |
| Two writers on the same row at the same time | Lock |
| Something failed before the `COMMIT` | `ROLLBACK` |
| Something failed after the `COMMIT` | Compensation |

### Pessimistic lock in practice

Holding the lock until the payment answers looks tempting, because a refused card would need only a `ROLLBACK`. But an external call inside the transaction hurts two groups:

- Whoever wants the same row waits for the lock. With a 3-second payment, the row sells 1 unit every 3 seconds, 20 per minute, whatever the size of the pool.
- Whoever has nothing to do with that row waits for a connection. An open transaction holds one connection from the pool even while it is idle, and the ones waiting for the lock hold theirs too. With a pool of 10 and 10 buyers of the keyboard, the mouse page has no connection left. A bigger pool only postpones this.

So the lock should cover the shortest work possible, and only database work. Separate what talks to the database from what calls the outside: reserve and commit, release the connection, and only then call the payment, with a compensation if it is refused.

Ten buyers of the same product plus one read of another product, 3-second simulated payment, `pg` pool of 10. One run of each version, with a Node 26 script against Postgres 17 in Docker on my machine (WSL2):

| | Lock held during the payment | Lock only for the reservation |
| --- | --- | --- |
| Other product's page | 3.04 s | 0.04 s |
| Last buyer done | 30.48 s | 3.23 s |
| Final stock (from 50) | 40 | 40 |

Both are correct. The long lock charges in time.

In the code, don't touch the client after `release()`. The transaction belongs to the connection, not to the function, so a late `ROLLBACK` from a `catch` can undo the transaction of whoever got that connection next, without any error. Keeping the payment outside the `try` of the transaction avoids it.

### Optimistic lock in practice, and how to choose

Nobody locks while reading. Each writer checks, at write time, that the row is still the one it read: `UPDATE ... SET qty = $1, version = version + 1 WHERE id = $2 AND version = $3`. If someone wrote first, the version has changed and `rowCount` is 0. That is not an error, so the code has to handle it, usually by reading again and retrying. The read goes inside the retry loop: with the old version, the `UPDATE` would never match and the loop would never end.

It fits when conflicts are rare, or when a person thinks between the read and the write. A form that stays open for minutes is two HTTP requests, and a row lock can't be held between them.

Under contention the retries pile up. If 10 buyers always read together, 1 wins each round, so the total is 10 + 9 + ... + 1 = 55 updates for 10 sales. It grows with the square of the buyers, about n²/2. A script with 10 buyers and 50 ms between the read and the write sent exactly 55 updates, and the unluckiest buyer needed 10 attempts (one run, same setup as above). A real loop needs a retry limit and jitter.

The version only proves that nobody changed the row in between. It doesn't check that the value being written is right.

To choose, the first question is not how many conflicts there are, it's whether the whole decision fits in the `WHERE`:

1. It fits: one conditional `UPDATE`, with few or many conflicts. A coupon with limited uses is `SET remaining = remaining - 1 WHERE id = 1 AND remaining > 0`, and `rowCount` 0 means sold out. Writers still take turns on the row, but for much less time than with a `SELECT ... FOR UPDATE` and several round trips.
2. The decision is in the code and conflicts are frequent: pessimistic. Example: a withdrawal that reads the balance, the daily limit and the account rules, decides in milliseconds and writes.
3. The decision is in the code and conflicts are rare, or a person is thinking: optimistic. Example: two agents editing the same customer record.

## Trade-offs

| Option | Pick it when | What I give up |
| --- | --- | --- |
| Conditional `UPDATE` | The whole decision fits in the `WHERE` | Rules that need code or data from elsewhere |
| Pessimistic (`SELECT ... FOR UPDATE`) | Short logic between read and write, frequent conflicts | Others wait, each holding a connection; possible deadlocks when locking several rows |
| Optimistic (`version`) | Rare conflicts, or a person between read and write | Wasted work and retries under contention; the code must handle `rowCount` 0 |

## Where I've seen it

- HTTP has the same idea as the optimistic lock: `ETag` with `If-Match`, where the server answers 412 if the resource has changed.
- Lab 06 (courier assignment) compares these strategies with a Redis lock.

## Self-check

- Stock is reserved and committed, then the payment is refused. Why do neither a lock nor a `ROLLBACK` help?
- Why `qty = qty + 1` in the compensation and not the old value? What happens if it runs twice?
- A transaction holds a row lock during a 3-second HTTP call. What happens to who wants the same row? And to who wants another row?
- How many units per minute can that row sell? Does a bigger pool change it?
- Why is it dangerous to use a `pg` client after `release()`?
- In the optimistic lock, what tells you there was a conflict, and why must the read be inside the retry loop?
- Ten writers always read together and retry. How many updates in total?
- Coupon with 1,000 uses, withdrawal with rules in code, customer record open for minutes: which strategy for each, and why?

## Open questions

- What if the resource isn't a row in one database? Distributed locks come next, with lab 06.
- How do the stricter isolation levels (`REPEATABLE READ`, `SERIALIZABLE`) compare with an explicit `version` column?
- When do `NOWAIT` and `SKIP LOCKED` make sense?
