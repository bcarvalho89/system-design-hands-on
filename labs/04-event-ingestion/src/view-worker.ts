import { Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import { VIEWS_QUEUE, type ViewEvent } from './views.ts';
import { writeBatch } from './write-batch.ts';

const BATCH_SIZE = 500;
const FLUSH_MS = 1000;

type Pending = {
  event: ViewEvent;
  resolve: () => void;
  reject: (error: unknown) => void;
};

type ViewWorkerOptions = {
  pool: pg.Pool;
  connection: Redis;
  queueName?: string;
  batchSize?: number;
  flushMs?: number;
  crashAfterWrite?: boolean;
};

export function buildViewWorker({
  pool,
  connection,
  queueName = VIEWS_QUEUE,
  batchSize = BATCH_SIZE,
  flushMs = FLUSH_MS,
  crashAfterWrite = false,
}: ViewWorkerOptions) {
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
    queueName,
    (job) =>
      new Promise<void>((resolve, reject) => {
        pending.push({ event: job.data, resolve, reject });
        if (pending.length >= batchSize) void flush();
        else flushTimer ??= setTimeout(flush, flushMs);
      }),
    { connection, concurrency: batchSize },
  );

  worker.on('failed', (job, error) => console.error(`job ${job?.id} failed: ${error.message}`));
  return worker;
}
