# Concurrency and parallelism

Status: done

## Sources

- [Slides](https://docs.google.com/presentation/d/1n_jMcS5JRbd5kGaQnINlWpes3yGK5RyNg51A7zpxVtI/edit?usp=sharing) by Matheus Fidelis
- Matheus Fidelis, [Paralelismo, concorrência e multithreading](https://fidelissauro.dev/concorrencia-paralelismo/)

## In my words

### Process and thread
A process is a running program. It has the memory the OS gives it, isolated from other processes.
A thread is a sequence of instructions running inside a process. A process can have several, and all of them share the process's memory. It is the smallest unit the OS puts on a CPU core.
Node.js is single-threaded because the JS runs on a single thread, but there is the libuv pool, with 4 threads by default, for heavier operations such as reading files, `crypto` and `zlib`, so they don't block the main thread. The process already starts with several threads.

### Concurrency and parallelism
Concurrency is when a process can spread CPU time across several tasks in the same period (not at the same instant), switching between them.
Parallelism is running tasks at the same instant, on different cores.
Node's event loop gives concurrency for I/O without blocking the main thread.
Async is not parallelism. The thread is only released at an `await` on I/O. CPU work inside an `async` function still blocks.
In Node, we get parallelism with the libuv pool, by creating `worker_threads`, and with `cluster`. All of them are internal parallelism.
External parallelism (the more common one when talking about scaling) can be done with API replicas behind a load balancer, or with consumers reading the same queue.

### Race condition
A race condition is when several tasks read and change the same data, and the result depends on the order they ran in. When a request arrives between the read and the write (in the read → decide → write pattern), the data that was read may have changed by the time of the write.
For events arriving out of order between services, one fix is a state machine, where a state only accepts allowed transitions. Another is a version field: the producer numbers the events, and the consumer checks that the event is newer before writing.
Another problem that shows up is the lost update: two tasks read the same value and each writes a result computed from it. The second write wipes out the first, and one of the updates is lost. Possible fixes: optimistic lock, pessimistic lock or an atomic conditional update.

### Optimistic lock, pessimistic lock and last-write-wins
An atomic conditional update is a way to write to the database where a single SQL statement does the read → decide → write, so data is never written based on stale information. It only works when the whole decision fits in the statement. If the app needs logic between the read and the write, use a lock.
An optimistic lock works when conflicts between concurrent writes are rare. The `UPDATE` checks the version and increments it. When another task tries to write with the old version, the `UPDATE` finds no row and returns 0. It's up to the app to read again or give up.
A pessimistic lock works when conflicts will certainly happen. The row is locked by the `SELECT` while the transaction runs, and only after it finishes do the other transactions continue, already with the updated data. This raises latency under many concurrent requests and can cause deadlocks. The lock is only released at `COMMIT` or `ROLLBACK`.
LWW (last-write-wins) and the optimistic lock look alike because both rely on "versions", but the logic each one uses is different.
In the optimistic lock the version is incremented and the app looks for a specific version. LWW checks whether the event's version is greater (newer) than the stored version, and on a conflict the lower version is discarded.

### Mutex, spinlock and semaphore
Protections inside the process, in memory.
A mutex (mutual exclusion) is an idea similar to the database's pessimistic lock: tasks that reach the same piece of code wait until the one that arrived first finishes. The critical section becomes a single queue, so it must stay small, with no slow call inside. With parallelism across replicas, each replica only sees its own process. In that case, the protection must live in a shared place.
A spinlock is similar to a mutex, but instead of waiting idle, it spins in a loop asking whether the lock is free. It is an active wait: for very short waits (nanoseconds) it is faster than sleeping and waking up, but when the wait is longer, it keeps burning CPU. In Node, spinning a loop blocks the whole thread, and whoever holds the lock can't run to release it.
The connection pool (at most 10 connections by default in `pg`) and the libuv pool (at most 4 threads) are examples of a semaphore. It lets N tasks run at the same time while the others wait in a queue. It protects a resource from too much load, and the total time is ⌈tasks ÷ slots⌉ (rounded up) × duration.

### Deadlock and starvation
A deadlock is when two or more tasks wait forever for a resource the other one holds, forming a waiting cycle. Postgres has a deadlock detector that spots this and aborts one of the parties, so the caller has to handle the error and try again. In memory there is no detector: it hangs forever, with no error. Prevention is to **always** lock in the same order (lowest id first).
Starvation is when a task never gets the resource, or takes a very long time to get it. Examples: a priority queue where only the most urgent tasks run, or a spinlock where whoever asks at the right moment wins, with no arrival order. The fix is fairness: serve in FIFO order.

## Trade-offs

| Choice | Gain | Give up | Pick it when |
| --- | --- | --- | --- |
| Atomic conditional update (`qty = qty - 1 WHERE qty > 0`) | No app-side lock, no retries; the row lock lasts only for the statement | The whole decision must fit in one SQL statement | Counters, stock, balances with a simple rule |
| Pessimistic lock (`SELECT ... FOR UPDATE`) | Strong consistency when logic runs between the read and the write | Everyone else queues until `COMMIT`; throughput drops; deadlocks if lock order varies | Conflicts are the norm (transfers, seat booking) and the transaction is short |
| Optimistic lock (`version` column) | No waiting; high throughput when conflicts are rare | Retries pile up under contention; the app must handle 0 rows updated | Conflicts are the exception (profile edits, admin forms) |
| Last-write-wins (`WHERE event_version < $new`) | No coordination between consumers; stale events are dropped | The losing write is silently discarded | Applying events that can arrive out of order |
| State machine with allowed transitions | Uses the domain to reject impossible moves | Only works when the flow has a clear direction | Order or payment status |
| In-process mutex | Simple; protects a critical section in memory | Serializes the section; only covers one process; no deadlock detection | A single process sharing state across `await`s |
| Semaphore (N slots) | Caps load on a resource | Work beyond N waits; total time is ⌈tasks ÷ slots⌉ × duration | Connection pools, calls to a rate-limited API |
| Spinlock | No sleep and wake-up cost for nanosecond waits | Burns CPU; in Node it blocks the only JS thread | OS kernels, databases, languages with real threads; never in Node app code |
| CPU work on the main thread | Simple | Blocks every other request, including `/health` | Never for more than a few milliseconds |
| `worker_threads` / `cluster` | Real parallelism for CPU work / all cores for the whole API | More memory; workers share no state | CPU-heavy code / one container per core is not an option |

## Where I've seen it

Measured on my machine under WSL2 (Node 26.13.0, Postgres 17 in Docker Compose from lab 01), on 2026-11-16. One run each. These runs show the mechanism and are not benchmarks.

Threads in one Node process, counted from `/proc/<pid>/task`:

| State | Threads |
| --- | --- |
| Idle (`setInterval` only) | 7: `node-MainThread`, 4× `node-V8Worker`, `DelayedTaskSche`, `SignalInspector` |
| After one `crypto.pbkdf2` call | 11: the same 7 plus 4× `libuv-worker`, created together on first use |

Three tasks started with `Promise.all`, timed with `performance.now()`:

| Task | Total |
| --- | --- |
| `await sleep(1000)` (waiting, like I/O) | 1,002 ms |
| `busy(1000)`, a `while` loop holding the CPU, inside an `async` function | 2,999 ms |

Shared counter, 100 concurrent increments with `await sleep(1)` between the read and the write:

| Version | Final value | Total |
| --- | --- | --- |
| No protection | 1 | about 1 ms |
| Promise-chain mutex | 100 | 110 ms |

Semaphore with 3 slots and 10 tasks of 1 s each: tasks entered at 0, 1,000, 2,000 and 3,000 ms (3, 3, 3, 1); all finished at 4,000 ms.

Postgres, two `psql` sessions, one stock row with `qty = 1`:

| Approach | Session B's result |
| --- | --- |
| Read, compute in the app, `UPDATE ... SET qty = 0` | `UPDATE 1`: both sales went through, table shows `qty = 0` (lost update) |
| `UPDATE ... SET qty = qty - 1 WHERE qty > 0` | `UPDATE 0`: no second sale |
| `SELECT ... FOR UPDATE` | B's `SELECT` blocked until A's `COMMIT`, then read 0 |
| `UPDATE ... WHERE version = 1` with `version = version + 1` | `UPDATE 0`: conflict detected; final `qty = 0, version = 2` |
| Two rows locked in opposite order | `ERROR: deadlock detected` after `deadlock_timeout` (1 s); B aborted, A continued |

## Self-check

Answer out loud, then write short answers here.

1. What is the difference between a process and a thread? What do threads in the same process share?
2. "Node is single-threaded." What exactly runs on one thread, and how many threads does an idle Node process have?
3. Six `crypto.pbkdf2` calls of 1 s each start at once with the default libuv pool. How long until the last one finishes?
4. Define concurrency and parallelism. Which one does the event loop give you?
5. Why does wrapping CPU work in an `async` function and `Promise.all` not make it parallel?
6. Name three ways to get parallelism in Node, and say what each is for.
7. Give an example of internal parallelism and of external parallelism.
8. Ten requests each spend 200 ms of CPU on the main thread, then a `GET /health` arrives. Roughly how long does `/health` wait?
9. What is a race condition? What is a lost update, and why did the counter end at 1 instead of 100?
10. Two payment events arrive out of order. Why does an idempotency key not fix it, and what does?
11. Name three ways to prevent a lost update in Postgres. In the optimistic lock, which statement detects the conflict?
12. How is last-write-wins different from an optimistic lock?
13. Pessimistic or optimistic: a flash sale of 50 tickets for 10,000 buyers, and a user editing their bio. What beats both for the flash sale?
14. Why does an in-process mutex not protect three API replicas?
15. A semaphore has 3 slots and 10 tasks of 1 s arrive. How long does it take? Name two semaphores you already used.
16. What is a deadlock? What did Postgres do about it, and what happens with two in-memory mutexes instead?
17. Transfers Ana → Bruno and Bruno → Ana run at the same time. How do you avoid a deadlock without serializing every transfer?
18. What is starvation, and how is it different from a deadlock?

## Open questions

- The article's Redis and Zookeeper locks check whether the lock exists and then create it in two steps. What goes wrong between the two, and what is the safe version? (Distributed locks block, Nov 24.)
- What is a monitor? The article names it next to mutexes and semaphores but does not explain it.
- How many `worker_threads` or `cluster` workers should a container with 2 vCPUs run? (Lab 02.)
