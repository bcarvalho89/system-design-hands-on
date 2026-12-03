import Fastify, { type FastifyServerOptions } from "fastify";
import type { Queue } from "bullmq";
import type pg from "pg";
import type { PaymentCaptured } from "./payments.ts";
import { paymentRoutes } from "./routes/payments.ts";

type BuildAppOptions = {
  queue: Queue<PaymentCaptured>;
  pool: pg.Pool;
  logger?: FastifyServerOptions["logger"];
};

export async function buildApp({ queue, pool, logger = false }: BuildAppOptions) {
  const app = Fastify({ logger });
  await app.register(paymentRoutes, { queue, pool });
  return app;
}
