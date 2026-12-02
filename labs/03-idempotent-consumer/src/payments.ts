import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { config } from './config.ts';

export const PAYMENTS_QUEUE = 'payments';
export const PAYMENTS_DLQ = 'payments-dlq';

const MAX_ATTEMPTS = 5;
const BACKOFF_MS = 1000;

export type PaymentCaptured = {
  messageId: string;
  paymentId: string;
  customerAccount: string;
  merchantAccount: string;
  amountCents: number;
};

export type DeadPayment = {
  message: PaymentCaptured;
  reason: string;
  attempts: number;
};

// BullMQ needs maxRetriesPerRequest: null on the connections its workers use for blocking commands.
export function createRedisConnection(): Redis {
  return new Redis(config.redisUrl, { maxRetriesPerRequest: null });
}

export function enqueuePayment(
  queue: Queue<PaymentCaptured>,
  message: PaymentCaptured,
  backoffMs = BACKOFF_MS,
) {
  return queue.add('payment-captured', message, {
    attempts: MAX_ATTEMPTS,
    backoff: { type: 'exponential', delay: backoffMs, jitter: 0.5 },
  });
}
