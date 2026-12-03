import type { Redis } from 'ioredis';
import type pg from 'pg';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import type { DeadPayment, PaymentCaptured } from './payments.ts';
import { enqueueWebhook } from './webhooks.ts';

type PaymentWorkerOptions = {
  pool: pg.Pool;
  connection: Redis;
  queueName: string;
  dlqName: string;
  gatewayFailures?: number;
  crashAfterCommit?: boolean;
  webhooksName: string;
};

function chargeGateway(attemptsMade: number, gatewayFailures: number): void {
  if (attemptsMade < gatewayFailures) throw new Error('gateway timeout');
}

function validatePayment(message: PaymentCaptured): void {
  if (!Number.isInteger(message.amountCents) || message.amountCents <= 0) {
    throw new UnrecoverableError(`invalid amount: ${message.amountCents}`);
  }
}

async function recordPayment(pool: pg.Pool, message: PaymentCaptured): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rowCount } = await client.query(
      'INSERT INTO processed_messages (message_id) VALUES ($1) ON CONFLICT (message_id) DO NOTHING',
      [message.messageId],
    );

    if (rowCount === 0) {
      await client.query('COMMIT');
      return false;
    }

    await client.query(
      'INSERT INTO ledger_entries (payment_id, account, amount_cents) VALUES ($1, $2, $3)',
      [message.paymentId, message.customerAccount, -message.amountCents],
    );
    await client.query(
      'INSERT INTO ledger_entries (payment_id, account, amount_cents) VALUES ($1, $2, $3)',
      [message.paymentId, message.merchantAccount, message.amountCents],
    );
    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export function buildPaymentWorker(options: PaymentWorkerOptions) {
  const { pool, connection, queueName, dlqName, gatewayFailures = 0, crashAfterCommit = false, webhooksName } = options;

  const deadLetters = new Queue<DeadPayment>(dlqName, { connection });
  const webhooks = new Queue<PaymentCaptured>(webhooksName, { connection });

  const worker = new Worker<PaymentCaptured>(
    queueName,
    async (job) => {
      console.log(`${new Date().toISOString()} job ${job.id}: attempt ${job.attemptsMade + 1}`);

      validatePayment(job.data);

      chargeGateway(job.attemptsMade, gatewayFailures);

      const recorded = await recordPayment(pool, job.data);

      await enqueueWebhook(webhooks, job.data);

      if (crashAfterCommit) {
        console.log(`job ${job.id}: crashing after commit`);
        process.exit(1);
      }

      console.log(`job ${job.id}: ${recorded ? 'recorded' : 'duplicate, skipped'} ${job.data.paymentId}`);
    },
    { connection, lockDuration: 5000, stalledInterval: 5000 },
  );

  worker.on('failed', async (job, err) => {
    console.log(`job ${job?.id} failed: ${err.message}`);
    if (!job || !job.finishedOn) return;

    try {
      await deadLetters.add(
        'dead-payment',
        { message: job.data, reason: err.message, attempts: job.attemptsMade },
        { jobId: job.data.messageId },
      );
      console.log(`job ${job.id}: moved to ${dlqName}`);
    } catch (dlqErr) {
      console.error(`job ${job.id}: could not move to ${dlqName}`, dlqErr);
    }
  });

  return {
    deadLetters,
    webhooks,
    async close() {
      await worker.close();
      await deadLetters.close();
      await webhooks.close();
    },
  };
}
