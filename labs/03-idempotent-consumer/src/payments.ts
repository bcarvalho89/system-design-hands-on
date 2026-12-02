import { Redis } from 'ioredis';
import { config } from './config.ts';

export const PAYMENTS_QUEUE = 'payments';
export const PAYMENTS_DLQ = 'payments-dlq';

export type PaymentCaptured = {
  messageId: string;
  paymentId: string;
  customerAccount: string;
  merchantAccount: string;
  amountCents: number;
};

// BullMQ needs maxRetriesPerRequest: null on the connections its workers use for blocking commands.
export function createRedisConnection(): Redis {
  return new Redis(config.redisUrl, { maxRetriesPerRequest: null });
}
