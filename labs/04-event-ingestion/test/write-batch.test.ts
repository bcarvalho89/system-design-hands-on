import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeBatch } from '../src/write-batch.ts';
import { newEvent, setup } from './helpers.ts';

test('writeBatch counts a redelivered batch once', async (t) => {
  const { itemId, pool } = await setup(t);
  const events = [newEvent(itemId), newEvent(itemId), newEvent(itemId)];

  await writeBatch(pool, events);
  await writeBatch(pool, events);

  const views = await pool.query(
    'SELECT count(*)::int AS n FROM views WHERE item_id = $1',
    [itemId],
  );
  const hourly = await pool.query(
    'SELECT sum(views)::int AS n FROM item_views_hourly WHERE item_id = $1',
    [itemId],
  );

  assert.equal(views.rows[0].n, events.length);
  assert.equal(hourly.rows[0].n, events.length);
});