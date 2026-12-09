import { randomInt, randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Queue } from 'bullmq';
import pg from 'pg';
import { buildApp } from '../src/app.ts';
import { config } from '../src/config.ts';
import { createRedisConnection, type ViewEvent } from '../src/views.ts';

// Seeded items use small ids; a high random id keeps each test's rows apart from the seed and from other tests.
const TEST_ITEM_ID_MIN = 1_000_000_000;
const TEST_ITEM_ID_MAX = 2_000_000_000;

export function newEvent(itemId: number, overrides: Partial<ViewEvent> = {}): ViewEvent {
  return { eventId: randomUUID(), itemId, viewedAt: new Date().toISOString(), ...overrides };
}

export async function setup(t: TestContext) {
  const itemId = randomInt(TEST_ITEM_ID_MIN, TEST_ITEM_ID_MAX);
  const queueName = `views-test-${randomUUID()}`;
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  const connection = createRedisConnection();
  const queue = new Queue<ViewEvent>(queueName, { connection });
  const app = await buildApp({ pool, queue });

  t.after(async () => {
    await app.close();
    await queue.obliterate({ force: true });
    await queue.close();
    await pool.query('DELETE FROM views WHERE item_id = $1', [itemId]);
    await pool.query('DELETE FROM item_views_hourly WHERE item_id = $1', [itemId]);
    await connection.quit();
    await pool.end();
  });

  return { itemId, queueName, pool, connection, queue, app };
}

const WAIT_POLL_MS = 20;
const WAIT_TIMEOUT_MS = 5000;

export async function waitFor(condition: () => Promise<boolean>) {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await sleep(WAIT_POLL_MS);
  }
}
