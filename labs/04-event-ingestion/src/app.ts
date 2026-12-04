import Fastify, { type FastifyServerOptions } from 'fastify';
import type pg from 'pg';
import { viewRoutes } from './routes/views.ts';

type BuildAppOptions = {
  pool: pg.Pool;
  logger?: FastifyServerOptions['logger'];
};

export async function buildApp({ pool, logger = false }: BuildAppOptions) {
  const app = Fastify({ logger });
  await app.register(viewRoutes, { pool });
  return app;
}
