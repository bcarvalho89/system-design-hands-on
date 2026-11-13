import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Redis from 'ioredis';
import { buildApp } from '../src/app.ts';
import { buildLinkRedisKey } from '../src/helpers.ts';

const databaseURL = process.env.DATABASE_URL!;
const redisURL = process.env.REDIS_URL!;

let app: Awaited<ReturnType<typeof buildApp>>;
let redis: Redis;

before(async () => {
    app = await buildApp({ databaseURL, redisURL, logger: false });
    redis = new Redis(redisURL);
});

after(async () => {
    await app.close();
    await redis.quit();
});

const createALinkRequest = async({url}: {url: string} = {url: 'https://example.com'}): Promise<{slug: string, status: number, url: string}> => {
    const res = await app.inject({
        method: 'POST',
        url: '/links',
        payload: { url }
    });

    return {
        slug: res.json().slug,
        status: res.statusCode,
        url
    }
}

const getALink = async(slug: string) => {
    return await app.inject({
        method: 'GET',
        url: `/${slug}`,
    });
}

test('POST /links with a valid URL returns 201 and a slug', async () => {
    const res = await createALinkRequest();

    assert.equal(res.status, 201);
    assert.match(res.slug, /^[\w-]+$/);
});

test('POST /links with an invalid URL returns 400', async () => {
    const res = await createALinkRequest({ url: 'javascript:void()' });

    assert.equal(res.status, 400);
});

test('GET /:slug for a missing slug returns 404', async () => {
    const res = await getALink('nao-existe')

    assert.equal(res.statusCode, 404);
    assert.equal(res.json().message, 'Link not found');
});

test('GET /:slug on a cold key redirects and stores the URL in Redis', async () => {
    const {slug, url} = await createALinkRequest();
    const slugKey = buildLinkRedisKey(slug);

    assert.equal(await redis.get(slugKey), null);

    const res = await getALink(slug);

    assert.equal(res.statusCode, 302);
    assert.equal(await redis.get(slugKey), url);
});

test('PATCH /links/:slug deletes the key and the next redirect uses the new URL', async () => {
    const {slug, url} = await createALinkRequest();
    const slugKey = buildLinkRedisKey(slug);
    const newUrl = 'https://example.com/new';

    await getALink(slug);

    assert.equal(await redis.get(slugKey), url);

    const res = await app.inject({
        method: 'PATCH',
        url: `/links/${slug}`,
        payload: { url: newUrl }
    });

    assert.equal(res.statusCode, 204);

    assert.equal(await redis.get(slugKey), null);
    
    const resGetLink = await getALink(slug);

    assert.equal(await redis.get(slugKey), newUrl);
    assert.equal(resGetLink.headers.location, newUrl)

});

test('20 concurrent reads of a cold key run one origin query', async (t) => {
    const logLines: any[] = [];
    const logger = (line: string) => {
        logLines.push(JSON.parse(line));
    }

    const slowApp = await buildApp({ databaseURL, redisURL, originDelayMs: 200, logger: {stream: { write(line) {logger(line)} }} });

    t.after(() => slowApp.close());

    const {slug} = await createALinkRequest();
    const slugKey = buildLinkRedisKey(slug);

    assert.equal(await redis.get(slugKey), null);

    const responses = await Promise.all(
        Array.from({ length: 20 }, () => 
            slowApp.inject({ method: 'GET', url: `/${slug}` }))
    );
    
    assert.equal(responses.every((res) => res.statusCode === 302), true);

    const queryOnlyLogs = logLines.filter((item) => item.origin && item.origin === 'query');

    assert.equal(queryOnlyLogs.length, 1);
});
