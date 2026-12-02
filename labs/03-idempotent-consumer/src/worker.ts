import pg from 'pg';
import { Worker } from 'bullmq';
import { config } from './config.ts';
import { PAYMENTS_QUEUE, createRedisConnection, type PaymentCaptured } from './payments.ts';

const pool = new pg.Pool({ connectionString: config.databaseUrl });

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
    const recorded = await recordPayment(job.data);

    if(process.env.CRASH_AFTER_COMMIT === '1') {
        console.log(`job ${job.id}: crashing after commit`);
        process.exit(1);
    }

    console.log(`job ${job.id}: ${recorded ? 'recorded' : 'duplicate, skipped'} ${job.data.paymentId}`);
  },
  { connection: createRedisConnection(), lockDuration: 5000, stalledInterval: 5000 },
);

worker.on('failed', (job, err) => console.log(`job ${job?.id} failed: ${err.message}`));