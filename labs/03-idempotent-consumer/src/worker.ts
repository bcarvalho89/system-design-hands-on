import pg from 'pg';
import { config } from './config.ts';
import { buildPaymentWorker } from './payment-worker.ts';
import { PAYMENTS_DLQ, PAYMENTS_QUEUE, createRedisConnection } from './payments.ts';
import { WEBHOOKS_QUEUE, buildWebhookWorker } from './webhooks.ts';

const connection = createRedisConnection();

buildWebhookWorker(connection, WEBHOOKS_QUEUE);

buildPaymentWorker({
  pool: new pg.Pool({ connectionString: config.databaseUrl }),
  connection,
  queueName: PAYMENTS_QUEUE,
  dlqName: PAYMENTS_DLQ,
  gatewayFailures: Number(process.env.GATEWAY_FAILURES ?? 0),
  crashAfterCommit: process.env.CRASH_AFTER_COMMIT === '1',
  webhooksName: WEBHOOKS_QUEUE
});
