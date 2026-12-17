# Distributed locks

Status: doing

## Sources

- Redis docs, [Distributed locks with Redis](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)
- Redis docs, [`SET`](https://redis.io/docs/latest/commands/set/)
- Martin Kleppmann, [How to do distributed locking](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)
- First contact in this repo: [Optimistic and pessimistic locks](optimistic-and-pessimistic-locks.md)

## In my words

### When a database lock is not enough

A row lock protects a row while two transactions dispute it, until the `COMMIT` or `ROLLBACK`. It doesn't matter how many API instances there are: if they all write to the same database, the dispute happens there, and the database puts them in line. Ten instances accepting the same order with a conditional `UPDATE` still give one winner.

It stops being enough when the dispute is not over a row but over a piece of work that happens outside the database: generating a report, sending emails, calling an API. The database doesn't see two instances doing the same work.

Example: a report goes out at 8:00 and takes about 40 seconds. A `let running = false` flag in the code works with one instance. With 4, each process has its own memory and its own flag, so every store gets 4 emails.

A `SELECT ... FOR UPDATE` held during the whole job would work, but it keeps a transaction open and a pool connection busy for 40 seconds. A distributed lock puts the flag in a place every instance can reach, such as Redis, outside any transaction.

### `SET NX` with a TTL, and a safe release

Each part of the Redis lock is there because of a failure:

| Failure | What fixes it |
| --- | --- |
| Two instances check and write at the same time | `NX`: writes only if the key doesn't exist, in one command |
| The holder dies before the `DEL`, and the key stays forever | TTL: `SET lock:daily-report <token> NX PX 60000`, in the same command |
| A slow holder deletes a lock that already belongs to someone else | The value is a token, random for each acquisition, and only its owner may delete the key |
| The lock changes hands between the `GET` and the `DEL` | Compare and delete in one step: a Lua script, or `DELEX key IFEQ token` in recent Redis versions |

The TTL has to be longer than the normal duration of the job, with some slack. The retries of the other instances have to last longer than the TTL, or they all give up before the lock is free. Whoever takes over starts from the beginning, so the work itself still needs idempotency: the lock doesn't remember what was already done.

The last row is the check-then-act race again. `if (owner === myToken)` compares a copy in memory, read before the lock changed hands, so it passes and the `DEL` removes the lock of the new owner.

### The lock that expires while its holder is paused, and the fencing token

### Redlock, and when not to use a distributed lock

## Trade-offs

## Where I've seen it

## Self-check

## Open questions
