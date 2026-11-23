import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.ts';

const trpcQuery = (path: string, input: unknown) =>
    `/trpc/${path}?input=${encodeURIComponent(JSON.stringify(input))}`;

test('user.byId answers 404 NOT_FOUND for an unknown id', async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const res = await app.inject({ method: 'GET', url: trpcQuery('user.byId', { id: 999_999 }) });

    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error.data.code, 'NOT_FOUND');
});

test('user.byId returns the user for a known id',  async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const res = await app.inject({ method: 'GET', url: trpcQuery('user.byId', { id: 1 }) });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().result.data.name, 'Ana');
});

test('user.create answers 400 BAD_REQUEST for an empty name',  async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const res = await app.inject({ method: 'POST', url: '/trpc/user.create', payload: {name: ''}});

    assert.equal(res.statusCode, 400);
});

test('user.create answers 405 when called with GET', async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const res = await app.inject({ method: 'GET', url: trpcQuery('user.create', { name: 'Bruno' })})

    assert.equal(res.statusCode, 405);
});

test('GET /users/:id answers 400 for a non-numeric id',  async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const res = await app.inject({ method: 'GET', url: '/users/abc' });

    assert.equal(res.statusCode, 400);
});