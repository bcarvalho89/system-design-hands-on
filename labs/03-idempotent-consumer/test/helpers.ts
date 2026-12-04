import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { Queue, QueueEvents } from 'bullmq';
import { buildApp } from '../src/app.ts';
import { config } from '../src/config.ts';
import { buildPaymentWorker } from '../src/payment-worker.ts';
import { buildWebhookWorker, enqueueWebhook } from '../src/webhooks.ts';
import { createRedisConnection, enqueuePayment, type DeadPayment, type PaymentCaptured } from '../src/payments.ts';

const TEST_BACKOFF_MS = 10;
const JOB_TIMEOUT_MS = 5000;
const DLQ_POLL_MS = 20;
const DLQ_POLLS = 50;

export function newPayment(overrides: Partial<PaymentCaptured> = {}): PaymentCaptured {
  return {
    messageId: randomUUID(),
    paymentId: `pay_${randomUUID()}`,
    customerAccount: 'customer:test',
    merchantAccount: 'merchant:test',
    amountCents: 10_000,
    ...overrides,
  };
}

export async function setup(t: TestContext, options: { gatewayFailures?: number } = {}) {
  const queueName = `payments-test-${randomUUID()}`;
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  const connection = createRedisConnection();
  const queue = new Queue<PaymentCaptured>(queueName, { connection });
  const queueEvents = new QueueEvents(queueName, { connection });
  const worker = buildPaymentWorker({ pool, connection, queueName, dlqName: `${queueName}-dlq`, webhooksName: `${queueName}-webhooks`, ...options });

  t.after(async () => {
    await worker.close();
    await queueEvents.close();
    await queue.obliterate({ force: true });
    await worker.deadLetters.obliterate({ force: true });
    await worker.webhooks.obliterate({ force: true });
    await queue.close();
    await connection.quit();
    await pool.end();
  });

  await queueEvents.waitUntilReady();

  return {
    // The worker adds to the DLQ after the job has already failed, so the message shows up a moment later.
    async waitForDeadLetter(messageId: string): Promise<DeadPayment | undefined> {
      for (let i = 0; i < DLQ_POLLS; i++) {
        const job = await worker.deadLetters.getJob(messageId);
        if (job) return job.data;
        await sleep(DLQ_POLL_MS);
      }
    },

    countDeadLetters: () => worker.deadLetters.getWaitingCount(),

    // Resolves when the job completes, rejects with the job's error on its final failure.
    // Resolves with the number of attempts the job took.
    async process(message: PaymentCaptured): Promise<number> {
      const job = await enqueuePayment(queue, message, TEST_BACKOFF_MS);
      await job.waitUntilFinished(queueEvents, JOB_TIMEOUT_MS);
      const finished = await queue.getJob(job.id!);
      return finished!.attemptsMade;
    },

    async ledgerAmounts(paymentId: string): Promise<number[]> {
      const { rows } = await pool.query<{ amount_cents: string }>(
        'SELECT amount_cents FROM ledger_entries WHERE payment_id = $1 ORDER BY amount_cents',
        [paymentId],
      );
      return rows.map((row) => Number(row.amount_cents));
    },
  };
}

export async function setupApi(t: TestContext) {
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  const connection = createRedisConnection();
  const queue = new Queue<PaymentCaptured>(`payments-api-test-${randomUUID()}`, { connection });
  const app = await buildApp({ queue, pool });

  t.after(async () => {
    await app.close();
    await queue.obliterate({ force: true });
    await queue.close();
    await connection.quit();
    await pool.end();
  });

  return {
    postPayment: (key: string | undefined, body: object) =>
      app.inject({
        method: 'POST',
        url: '/payments',
        headers: key === undefined ? {} : { 'idempotency-key': key },
        payload: body,
      }),

    countJobs: () => queue.getWaitingCount(),
  };
}

// A receiver that answers 500 to its first `failures` calls and 204 after that.
export async function startReceiver(t: TestContext, failures = 0) {
  let calls = 0;
  const server = createServer((request, response) => {
    calls++;
    request.resume();
    response.writeHead(calls <= failures ? 500 : 204).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/webhooks`, calls: () => calls };
}

export async function setupWebhooks(t: TestContext, url: string) {
  const queueName = `webhooks-test-${randomUUID()}`;
  const connection = createRedisConnection();
  const queue = new Queue<PaymentCaptured>(queueName, { connection });
  const queueEvents = new QueueEvents(queueName, { connection });
  const worker = buildWebhookWorker(connection, queueName, url);

  t.after(async () => {
    await worker.close();
    await queueEvents.close();
    await queue.obliterate({ force: true });
    await queue.close();
    await connection.quit();
  });

  await queueEvents.waitUntilReady();

  return {
    async deliver(message: PaymentCaptured): Promise<void> {
      const job = await enqueueWebhook(queue, message, TEST_BACKOFF_MS);
      await job.waitUntilFinished(queueEvents, JOB_TIMEOUT_MS);
    },
  };
}
