import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { PAYMENTS_QUEUE, createRedisConnection, type PaymentCaptured } from './payments.ts';

const count = Number(process.argv[2] ?? 1);
const connection = createRedisConnection();
const queue = new Queue<PaymentCaptured>(PAYMENTS_QUEUE, { connection });

for (let i = 0; i < count; i++) {
  const message: PaymentCaptured = {
    messageId: randomUUID(),
    paymentId: `pay_${randomUUID().slice(0, 8)}`,
    customerAccount: 'customer:ana',
    merchantAccount: 'merchant:bookstore',
    amountCents: Number(process.env.AMOUNT_CENTS ?? 10_000),
  };
  const job = await queue.add('payment-captured', message, {
    attempts: 5,
    backoff: {
      type: 'exponential',
      delay: 1000,
      jitter: 0.5
    }
  });
  console.log(`enqueued job ${job.id} for ${message.paymentId} (${message.amountCents} cents)`);
}

await queue.close();
await connection.quit();
