import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Queue } from 'bullmq';
import type pg from 'pg';
import { viewRoutes } from './routes/views.ts';
import type { ViewEvent } from './views.ts';

type BuildAppOptions = {
  pool: pg.Pool;
  queue: Queue<ViewEvent>;
  logger?: FastifyServerOptions['logger'];
};

export async function buildApp({ pool, queue, logger = false }: BuildAppOptions) {
  const app = Fastify({ logger });
  await app.register(viewRoutes, { pool, queue });
  return app;
}
