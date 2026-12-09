import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildViewWorker } from '../src/view-worker.ts';
import { newEvent, setup, waitFor } from './helpers.ts';

test('closing the worker writes the partial batch', async (t) => {
  const { itemId, queueName, pool, connection, queue } = await setup(t);
  const worker = buildViewWorker({ pool, connection, queueName });
  const events = [newEvent(itemId), newEvent(itemId), newEvent(itemId)];

  await queue.addBulk(events.map((data) => ({ name: 'view', data })));
  await waitFor(async () => (await queue.getActiveCount()) === events.length);

  await worker.close();

  const views = await pool.query(
    'SELECT count(*)::int AS n FROM views WHERE item_id = $1',
    [itemId],
  );
  assert.equal(views.rows[0].n, events.length);
});