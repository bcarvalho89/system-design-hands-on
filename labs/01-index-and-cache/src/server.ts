import { buildApp } from './app.ts';

const databaseURL = process.env.DATABASE_URL;
const redisURL = process.env.REDIS_URL;

if(!databaseURL) {
    throw new Error('Please provide the database URL');
}

if(!redisURL) {
    throw new Error('Please provide the redis URL');
}

const app = await buildApp({
    databaseURL,
    redisURL,
    originDelayMs: Number(process.env.ORIGIN_DELAY_MS ?? 0)
});

await app.listen({ port: 3000, host: '0.0.0.0'});
