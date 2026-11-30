# Node: promises and EventEmitter

Status: done

Node fundamentals, outside the course syllabus. Groundwork for lab 03 (BullMQ, idempotent consumer, retry).

## Sources

- [Node.js: The Node.js event loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
- [MDN: Using promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises)
- [MDN: Promise.all, allSettled, any, race](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise)
- [Node.js: Events](https://nodejs.org/api/events.html)
- [BullMQ: Workers](https://docs.bullmq.io/guide/workers) and [Events](https://docs.bullmq.io/guide/events)

## In my words

### 1. What a promise is, and when its callback runs

A promise is a request made to JavaScript with three states: Pending while it's in progress, Fulfilled when it finishes successfully and returns data, and Rejected when it finishes with an error and returns the error. It changes state only once.

A microtask is what each chained promise step does, like a `then` (or whatever comes after an `await`). The callback goes into the microtask queue and runs as soon as the current synchronous code finishes, before anything else.

A macrotask is what runs on a later turn of the event loop: timers (`setTimeout`, even with 0 ms) and network and disk I/O. That's why `setTimeout(0)` runs after every ready promise. The `new Promise` executor goes into no queue at all: it's synchronous and runs right away.

If a microtask always schedules another one (a `.then` that calls itself), the microtask queue never empties and the loop never reaches the macrotasks: timers don't fire and the HTTP server stops accepting requests. That's starvation. It doesn't overflow the stack or throw; the process just hangs with the CPU at 100%.

### 2. async/await and errors

An `async` function always returns a promise. An `async function p()` that returns 5 returns a Promise that becomes 5. If there's a `throw` inside it, the error doesn't go straight up: it becomes a rejected promise, and it only reaches the caller if the caller awaits it.

So the error can be caught by wrapping the call in a `try/catch` with `await`, for example `await p()`.

Without the `await`, the `try/catch` never sees the promise's error, and it becomes a floating promise. The promise is what rejects; since nobody handles it, Node (15+) sees an unhandled rejection and always kills the process, taking the other in-flight requests with it.

In a queue consumer, an email send without `await` that fails kills the worker: the job may go back to the queue as stalled and run again (a payment processed twice, if it isn't idempotent), or it may already be marked as completed and the receipt is lost without anyone knowing.

### 3. Sequential vs parallel: Promise.all, allSettled, race

An `await` inside a `for` makes one call at a time, and the total time is the sum (300 + 200 + 100 = 600 ms). With `Promise.all` the three start together and the total is the slowest one (300 ms). It isn't CPU parallelism, it's waiting on I/O at the same time.

A promise can't be cancelled. When one fails, `Promise.all` rejects right away, but the others keep running to the end; it just stops waiting. Real cancellation needs `AbortController`.

For reads: I need all of them to go on → `all`; each result stands on its own (home page widgets) → `allSettled`, which never rejects and reports the status of each. `race` takes the first one to finish (good for a timeout), `any` the first one that succeeds.

For writes with side effects (charging a card, reserving stock), parallel is risky with either one: I run them in sequence, the easy-to-undo step first, and if a step fails I undo the previous one (compensation, the idea behind a saga).

### 4. EventEmitter

`EventEmitter` is a notice board inside the process: `on` subscribes to an event, `emit` publishes it. It's everywhere in Node (the HTTP server, streams, `process`, the BullMQ worker).

`emit` is synchronous: it calls the listeners right away, in order, and only then returns. A slow listener blocks whoever emitted, and a `throw` in a listener goes up to whoever called `emit`.

An `async` listener is a floating promise: `emit` doesn't wait for it. In a `/pay` route that emits `'paid'` to send the receipt, the client gets ok, SMTP fails afterwards, and the unhandled rejection kills the process along with the other requests. An `'error'` event with no listener also kills the process.

Unlike a queue, `EventEmitter` stores nothing, has no retry and dies with the process. A queue (BullMQ) keeps the message outside the process, in Redis, retries with backoff and isolates the failure in a worker.

## Trade-offs

- `await` in a loop vs `Promise.all`: sequential is simpler and keeps load on the downstream low; `Promise.all` cuts latency to the slowest call but fires everything at once (a list of 1,000 ids means 1,000 concurrent calls). For large lists, limit concurrency.
- `all` vs `allSettled`: `all` when the result only makes sense whole; `allSettled` when partial results are useful. Neither cancels the calls still running.
- Writes with side effects: sequence in a safe order plus compensation, not parallel calls.
- `EventEmitter` vs a queue: the emitter is free and instant but in memory only; a queue adds Redis and latency but survives a crash, retries and moves work out of the request path.

## Where I've seen it

Scripts in a private scratch folder, Node v26.13.0, 1 run each:

- Order of `console.log`, `setTimeout(0)`, `.then` and a promise executor: `A D E C B` (sync, executor, sync, microtask, timer).
- `charge()` without `await` inside `try/catch`: printed `charged`, then the process exited with `Error: card declined`; the `catch` never ran.
- Three sleeps of 300, 200 and 100 ms: 601 ms in a `for` with `await`, 300 ms with `Promise.all`, results in list order.
- `Promise.all` with the 100 ms call failing: rejected at 105 ms; the 200 ms and 300 ms calls still finished at 201 ms and 300 ms.
- `Promise.allSettled` on the same calls: resolved at 300 ms with one `rejected` entry.
- `EventEmitter`: `before emit`, `listener got 42`, `after emit`.
- BullMQ 6.7.10 with `ioredis` 6.1.0 and Redis 8 in Docker: 3 jobs added with no worker stayed `waiting: 3`. A worker with default concurrency (1) finished 500 ms jobs about 500 ms apart. With `concurrency: 3`, 6 jobs took about 1 s in two waves of 3, matching 3 ÷ 0.5 s = 6 jobs/s. A worker that read `job.email` (undefined; the payload is in `job.data`) still marked every job completed.
- BullMQ 6 made `ioredis` an optional peer dependency: without it installed, creating a `Queue` failed with "could not load the optional 'ioredis' package".

## Self-check

- Why does `setTimeout(fn, 0)` run after a `.then` scheduled later in the same code?
- What happens to an HTTP server when a `.then` keeps scheduling itself?
- A `try/catch` wraps a call to an `async` function that throws, without `await`. What prints, and does the process survive?
- Three independent 50 ms reads: how long in a `for` with `await`, and with `Promise.all`?
- `Promise.all([chargeCard(), reserveStock()])` and the stock call fails. Is the card charged? How would you order these calls instead?
- When do you pick `allSettled` over `all`? `any` over `race`?
- Is `emit` synchronous or asynchronous? What happens to an `async` listener that rejects?
- A BullMQ worker with `concurrency: 4` and 200 ms jobs: what throughput?
- The producer ran twice with the same `paymentId`. Why can't BullMQ tell these jobs apart, and what can?

## Open questions

- How do you cap concurrency for `Promise.all` over a long list (a small pool, or a library like `p-limit`)?
- Passing an `AbortSignal` through `fetch`, `pg` and BullMQ: which of them actually stop the work?
- `process.nextTick` vs a promise microtask: which runs first, and when does it matter?
- BullMQ `jobId` deduplicates on enqueue. What does it miss that an idempotent consumer still has to handle? (Lab 03.)
