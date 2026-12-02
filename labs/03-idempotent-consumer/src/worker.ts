import pg from 'pg';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { config } from './config.ts';
import { PAYMENTS_QUEUE, PAYMENTS_DLQ, createRedisConnection, type PaymentCaptured } from './payments.ts';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
    
const GATEWAY_FAILURES = Number(process.env.GATEWAY_FAILURES ?? 0);

const deadLetters = new Queue(PAYMENTS_DLQ, { connection: createRedisConnection() });

function chargeGateway(attemptsMade: number): void {
  if (attemptsMade < GATEWAY_FAILURES) throw new Error('gateway timeout');
}

function validatePayment(message: PaymentCaptured): void {
  if (!Number.isInteger(message.amountCents) || message.amountCents <= 0) {
    throw new UnrecoverableError(`invalid amount: ${message.amountCents}`);
  }
}

async function recordPayment(message: PaymentCaptured): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rowCount } = await client.query('INSERT INTO processed_messages (message_id) VALUES ($1) ON CONFLICT (message_id) DO NOTHING', [message.messageId]);
   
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

const worker = new Worker<PaymentCaptured>(
  PAYMENTS_QUEUE,
  async (job) => {
    console.log(`${new Date().toISOString()} job ${job.id}: attempt ${job.attemptsMade + 1}`);

    validatePayment(job.data);

    chargeGateway(job.attemptsMade);

    const recorded = await recordPayment(job.data);

    if(process.env.CRASH_AFTER_COMMIT === '1') {
        console.log(`job ${job.id}: crashing after commit`);
        process.exit(1);
    }

    console.log(`job ${job.id}: ${recorded ? 'recorded' : 'duplicate, skipped'} ${job.data.paymentId}`);
  },
  { connection: createRedisConnection(), lockDuration: 5000, stalledInterval: 5000 },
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
    console.log(`job ${job.id}: moved to ${PAYMENTS_DLQ}`);
  } catch (dlqErr) {
    console.error(`job ${job.id}: could not move to ${PAYMENTS_DLQ}`, dlqErr);
  }
});