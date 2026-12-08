# Node: streams, backpressure and graceful shutdown

Status: doing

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

### 4. Graceful shutdown

## Trade-offs

## Where I've seen it

## Self-check

## Open questions
