import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.ts';

test('/health answers quickly while /cpu-pool runs CPU work', async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const cpuRequests = Array.from({ length: 3 }, () =>
        app.inject({ method: 'GET', url: '/cpu-pool?ms=300' }),
    );

    const start = performance.now();
    const health = await app.inject({ method: 'GET', url: '/health' });
    const healthMs = performance.now() - start;

    assert.equal(health.statusCode, 200);
    assert.ok(healthMs < 100, `/health took ${healthMs.toFixed(0)} ms`);

    for (const res of await Promise.all(cpuRequests)) {
        assert.deepEqual(res.json(), { ms: 300 });
    }
});

test('/health is blocked while /cpu runs on the main thread', async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const cpuRequests = Array.from({ length: 3 }, () =>
        app.inject({ method: 'GET', url: '/cpu?ms=300' }),
    );

    const start = performance.now();
    const health = await app.inject({ method: 'GET', url: '/health' });
    const healthMs = performance.now() - start;

    assert.equal(health.statusCode, 200);
    assert.ok(healthMs >= 300, `/health took ${healthMs.toFixed(0)} ms`);

    for (const res of await Promise.all(cpuRequests)) {
        assert.deepEqual(res.json(), { ms: 300 });
    }
});

test('/cpu-worker returns the requested ms and keeps /health responsive', async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const cpuRequests = Array.from({ length: 3 }, () =>
        app.inject({ method: 'GET', url: '/cpu-worker?ms=300' }),
    );

    const start = performance.now();
    const health = await app.inject({ method: 'GET', url: '/health' });
    const healthMs = performance.now() - start;

    assert.equal(health.statusCode, 200);
    assert.ok(healthMs < 150, `/health took ${healthMs.toFixed(0)} ms`);

    for (const res of await Promise.all(cpuRequests)) {
        assert.deepEqual(res.json(), { ms: 300 });
    }
});

test('/cpu-pool returns 400 when ms is not an integer', async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const res = await app.inject({ method: 'GET', url: '/cpu-pool?ms=abc' });

    assert.equal(res.statusCode, 400);
});

test('/hash returns ok', async (t) => {
    const app = await buildApp();
    t.after(() => app.close());

    const res = await app.inject({ method: 'GET', url: '/hash' });

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(), {ok: true});
});
