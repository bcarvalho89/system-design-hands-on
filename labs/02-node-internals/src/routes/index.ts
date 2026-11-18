import type { FastifyPluginAsync } from 'fastify';
import { Piscina } from 'piscina'

import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { pbkdf2 } from 'node:crypto';
import { msSchema } from '../schemas/index.ts';

const pbkdf2Async = promisify(pbkdf2);

const routes: FastifyPluginAsync = async (app) => {
    const pool = new Piscina({
        filename: new URL('../workers/busy-pool.ts', import.meta.url).href,
        minThreads: 10
    });
    app.addHook('onClose', () => pool.destroy());

    app.get('/health', (req, reply) => {

        return {
            ok: true
        }
    });

    app.get('/cpu', { schema: msSchema }, (req, reply) => {
        const { ms } = req.query as { ms: number };
        const finalTime = Date.now() + ms;

        while (Date.now() < finalTime) {
        }

        return {
            ms
        }
    });

    app.get('/cpu-worker', { schema: msSchema }, async (req, reply) => {
        const { ms } = req.query as { ms: number };
        const worker = new Worker(new URL('../workers/busy.ts', import.meta.url), { workerData: { ms } });

        const [result] = await once(worker, 'message');

        return result;
    });

    app.get('/cpu-pool', { schema: msSchema }, async (req, reply) => {
        const { ms } = req.query as { ms: number };

        return await pool.run({ ms });
    });

    app.get('/hash', async (req, reply) => {
        await pbkdf2Async('password', 'salt', 300000, 64, 'sha512')

        return { ok: true }
    });
};

export default routes;
