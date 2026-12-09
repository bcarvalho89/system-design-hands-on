import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setup } from './helpers.ts';

test('POST /views enqueues the event and returns its id', async (t) => {
  const { itemId, queue, app } = await setup(t);

  const response = await app.inject({ method: 'POST', url: '/views', payload: { itemId } });

  assert.equal(response.statusCode, 202);
  const { eventId } = response.json();
  const [job] = await queue.getJobs(['waiting']);
  assert.equal(job.data.eventId, eventId);
  assert.equal(job.data.itemId, itemId);
});

test('GET /items/:itemId/views sums the hourly rows', async (t) => {
  const { itemId, pool, app } = await setup(t);
  await pool.query(
    `INSERT INTO item_views_hourly (item_id, hour, views)
     VALUES ($1, '2026-12-09 10:00Z', 5), ($1, '2026-12-09 11:00Z', 10)`,
    [itemId],
  );

  const response = await app.inject({ method: 'GET', url: `/items/${itemId}/views` });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { itemId, views: 15 });
});

test('GET /items/:itemId/views returns 0 for an item with no views', async (t) => {
  const { itemId, app } = await setup(t);

  const response = await app.inject({ method: 'GET', url: `/items/${itemId}/views` });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { itemId, views: 0 });
});