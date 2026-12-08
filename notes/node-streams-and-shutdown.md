# Node: streams, backpressure and graceful shutdown

Status: done

Node fundamentals, outside the course syllabus. Groundwork for lab 04 part 2 (a queue between the API and a worker that writes in batches).

## Sources

- [Node.js: Stream](https://nodejs.org/api/stream.html)
- [Node.js: Backpressuring in streams](https://nodejs.org/en/learn/modules/backpressuring-in-streams)
- [Node.js: Process signal events](https://nodejs.org/api/process.html#signal-events)
- [Fastify: Server close](https://fastify.dev/docs/latest/Reference/Server/#close)
- [BullMQ: Graceful shutdown](https://docs.bullmq.io/guide/workers/graceful-shutdown)

## In my words

### 1. What a stream is

A stream is a flow of data that Node reads in small pieces called chunks instead of all at once. A chunk has a fixed, configurable maximum size (`highWaterMark`, 64 KB by default for file streams). Only a few chunks are in memory at a time: the stream reads a little ahead and then stops until the consumer asks for the next one, and the garbage collector frees the chunks already used. That's why memory stays flat no matter how big the file is.

Measured on 2026-12-07 (Node 26, WSL2, one run each): reading a 200 MB file with `readFile` peaked at 250 MB RSS; with `createReadStream` and `for await` it peaked at 70 MB, in 3200 chunks of 64 KB. About 50 MB of that is Node itself.

### 2. Backpressure

Backpressure is the signal that tells the producer to stop for a moment until the consumer catches up and the buffer empties. It happens whenever whoever produces is faster than whoever consumes (an API receiving events faster than the database writes them). In a `Writable`, `write()` always accepts the data, but returns `false` once the buffer goes over `highWaterMark`; the producer should stop and wait for the `'drain'` event before writing again. It's only a warning: if the producer ignores it, Node keeps buffering and memory grows.

Measured on 2026-12-07 (Node 26, WSL2, one run each), 5,000 events of 40 KB into a fake database taking ~1 ms per write: ignoring `false`, 200 MB piled up in the buffer, RSS peaked at 223 MB and the loop finished in 0.4 s; waiting for `'drain'`, at most 40 KB waited, RSS 65 MB, 5.7 s (about 900 writes/s, the database's pace). In the ignoring run, `process.exit(0)` killed the process with 0 of the 5,000 events written: the loop never awaited, so the database's timers never ran.

### 3. Process signals

A signal is a short message the operating system delivers to a process from outside, usually to ask it to stop: Ctrl+C sends `SIGINT`, `docker stop` and `kill <pid>` send `SIGTERM`. `SIGTERM` is the polite one only because it can be caught: by default it kills the process right away just like `SIGINT`, but a handler gets the chance to finish what's in flight first. `SIGKILL` (`kill -9`, or Docker after 10 s) can't be caught and kills the process on the spot. Once you register `process.on('SIGTERM', ...)`, Node no longer exits by itself: the handler is responsible for exiting, and a handler that forgets to call `process.exit` (or to close what keeps the event loop alive) leaves the process running.

Seen on 2026-12-08: with a `SIGINT` handler that only logs, repeated Ctrl+C never stopped the process. With a `SIGTERM` handler that calls `process.exit(0)`, the exit code was 0. Without a handler, `kill -TERM` gave exit code 143, which is 128 + 15 (the `SIGTERM` number); Docker shows it as `Exited (143)`. A process killed mid-request closes its TCP connections, so the client gets an immediate `ECONNRESET` (not a timeout) and doesn't know whether its write reached the database.

### 4. Graceful shutdown

Graceful shutdown is finishing what the process is doing before it exits: it stops taking new work and completes the work already in flight. The steps: catch `SIGTERM`; stop accepting new work (`server.close()` for HTTP, stop pulling jobs for a worker); finish what's in flight (for a worker that batches, write the partial batch now instead of waiting for it to fill up); close resources (database pool, Redis); exit with 0. Saving pending work to a local file doesn't help in a container, since the container and its file system are replaced on deploy. The real safety net is acking a message only after it's written: then even a `SIGKILL` loses nothing, the queue redelivers, and the consumer must be idempotent because the same message can arrive twice.

Seen on 2026-12-08 with a plain `node:http` server whose requests take 3 s: on `SIGTERM`, `server.close()` refused a new request right away, let the request in flight finish with its response, and exited with 0 after it.

## Trade-offs

## Where I've seen it

## Self-check

## Open questions
