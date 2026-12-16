import Fastify, { type FastifyServerOptions } from 'fastify';
import type { Db } from './db.ts';
import { orderRoutes } from './routes/orders.ts';

type BuildAppOptions = {
  db: Db;
  logger?: FastifyServerOptions['logger'];
};

export async function buildApp({ db, logger = false }: BuildAppOptions) {
  const app = Fastify({ logger });
  await app.register(orderRoutes, { db });
  return app;
}
