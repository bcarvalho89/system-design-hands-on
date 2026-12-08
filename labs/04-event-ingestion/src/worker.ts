import { Worker } from 'bullmq';
import pg from 'pg';
import { config } from './config.ts';
import { VIEWS_QUEUE, createRedisConnection, type ViewEvent } from './views.ts';
import { writeBatch } from './write-batch.ts';

const BATCH_SIZE = 500;
const FLUSH_MS = 1000;
const crashAfterWrite = process.env.CRASH_AFTER_WRITE === '1';

type Pending = {
  event: ViewEvent;
  resolve: () => void;
  reject: (error: unknown) => void;
};

const pool = new pg.Pool({ connectionString: config.databaseUrl });
let pending: Pending[] = [];
let flushTimer: NodeJS.Timeout | undefined;

async function flush() {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  const batch = pending;
  pending = [];
  if (batch.length === 0) return;

  try {
    await writeBatch(pool, batch.map((entry) => entry.event));
    if (crashAfterWrite) {
      console.log(`wrote ${batch.length} events, crashing before the jobs are acked`);
      process.exit(1);
    }
    batch.forEach((entry) => entry.resolve());
  } catch (error) {
    batch.forEach((entry) => entry.reject(error));
  }
}

// Each job stays active until its batch is written, so the job is acked only after the INSERT commits.
const worker = new Worker<ViewEvent>(
  VIEWS_QUEUE,
  (job) =>
    new Promise<void>((resolve, reject) => {
      pending.push({ event: job.data, resolve, reject });
      if (pending.length >= BATCH_SIZE) void flush();
      else flushTimer ??= setTimeout(flush, FLUSH_MS);
    }),
  { connection: createRedisConnection(), concurrency: BATCH_SIZE },
);

worker.on('failed', (job, error) => console.error(`job ${job?.id} failed: ${error.message}`));
console.log(`worker ${process.pid}: batches of ${BATCH_SIZE} or every ${FLUSH_MS} ms`);

process.once("SIGTERM", async () => {
  console.log("SIGTERM: closing");
  await worker.close();
  await pool.end();
  console.log("closed");
  process.exit(0);
});