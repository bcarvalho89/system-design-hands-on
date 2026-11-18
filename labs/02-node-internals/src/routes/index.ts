import type { FastifyPluginAsync } from 'fastify';

import {Worker} from 'node:worker_threads';
import {once} from 'node:events';

const routes: FastifyPluginAsync = async (app) => {
    app.get('/health', (req, reply) => {

        return {
            ok: true
        }
    });

    app.get('/cpu', {schema: {querystring: {
        type: 'object',
        properties: {
    ms: { type: 'integer', default: 200 },
    }}}}, (req, reply) => {
        const {ms} = req.query as { ms: number};
        const finalTime = Date.now() + ms;

        while(Date.now() < finalTime) {
        }
        
        return {
            ms
        }
    });

    app.get('/cpu-worker', {schema: {querystring: {
        type: 'object',
        properties: {
    ms: { type: 'integer', default: 200 },
    }}}}, async (req, reply) => {
        const {ms} = req.query as { ms: number};
        const worker = new Worker(new URL('../workers/busy.ts', import.meta.url), { workerData: {ms}});

        const [result] = await once(worker, 'message');

        return result;
    });
};

export default routes;
