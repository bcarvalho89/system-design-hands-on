import { Queue } from 'bullmq';
import pg from 'pg';
import { buildApp } from './app.ts';
import { PAYMENTS_QUEUE, createRedisConnection, type PaymentCaptured } from './payments.ts';
import { config } from './config.ts';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const connection = createRedisConnection();
const queue = new Queue<PaymentCaptured>(PAYMENTS_QUEUE, { connection });
const app = await buildApp({ queue, pool, logger: true });

await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });