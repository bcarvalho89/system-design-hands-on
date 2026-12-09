import pg from 'pg';
import { config } from './config.ts';
import { buildViewWorker } from './view-worker.ts';
import { createRedisConnection } from './views.ts';

const pool = new pg.Pool({ connectionString: config.databaseUrl });
const worker = buildViewWorker({
  pool,
  connection: createRedisConnection(),
  crashAfterWrite: process.env.CRASH_AFTER_WRITE === '1',
});
console.log(`worker ${process.pid} started`);

process.once("SIGTERM", async () => {
  console.log("SIGTERM: closing");
  await worker.close();
  await pool.end();
  console.log("closed");
  process.exit(0);
});
