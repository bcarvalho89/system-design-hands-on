import { buildApp } from './app.ts';

const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port)) {
    throw new Error('PORT must be an integer');
}

const app = await buildApp({ logger: { level: 'warn' } });

await app.listen({ port, host: '127.0.0.1' });
console.log(`pid ${process.pid} listening on ${port}`);
