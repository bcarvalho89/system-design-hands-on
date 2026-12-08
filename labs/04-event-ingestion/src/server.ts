import { Queue } from 'bullmq';
import pg from 'pg';
import { buildApp } from './app.ts';
import { config } from './config.ts';
import { VIEWS_QUEUE, createRedisConnection, type ViewEvent } from './views.ts';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const queue = new Queue<ViewEvent>(VIEWS_QUEUE, { connection: createRedisConnection() });
const app = await buildApp({ pool, queue, logger: true });

await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });
