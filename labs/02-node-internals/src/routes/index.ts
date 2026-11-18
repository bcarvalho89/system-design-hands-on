import type { FastifyPluginAsync } from 'fastify';
import {Piscina} from 'piscina'

import {Worker} from 'node:worker_threads';
import {once} from 'node:events';

const pool = new Piscina({
    filename: new URL('../workers/busy-pool.ts', import.meta.url).href,
    minThreads: 10
});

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

    app.get('/cpu-pool', {schema: {querystring: {
        type: 'object',
        properties: {
    ms: { type: 'integer', default: 200 },
    }}}}, async (req, reply) => {
        const {ms} = req.query as { ms: number};

        return await pool.run({ms});
    });
};

export default routes;
