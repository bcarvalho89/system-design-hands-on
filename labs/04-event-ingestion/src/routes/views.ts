import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { randomUUID } from "node:crypto";
import type { Queue } from "bullmq";
import { VIEWS_QUEUE, type ViewEvent } from "../views.ts";

type ViewRoutesOptions = { pool: pg.Pool; queue: Queue<ViewEvent> };

const viewPostSchema = {
  body: {
    type: "object",
    required: ["itemId"],
    properties: {
      itemId: { type: "integer", minimum: 1 },
    },
  },
};

const viewsGetSchema = {
  params: {
    type: "object",
    required: ["itemId"],
    properties: {
      itemId: { type: "integer", minimum: 1 },
    },
  },
};

export async function viewRoutes(
  app: FastifyInstance,
  { pool, queue }: ViewRoutesOptions,
) {
  app.post<{ Body: { itemId: number } }>(
    "/views",
    {
      schema: viewPostSchema,
    },
    async (request, reply) => {
      const { itemId } = request.body;
      const eventId = randomUUID();

      const event: ViewEvent = {
        eventId,
        itemId,
        viewedAt: new Date().toISOString(),
      };

      await queue.add("view", event, { removeOnComplete: true, removeOnFail: 1000});

      return reply.code(202).send({ eventId });
    },
  );

  app.get<{ Params: { itemId: number } }>(
    "/items/:itemId/views",
    {
      schema: viewsGetSchema,
    },
    async (request, reply) => {
      const { itemId } = request.params;

      const results = await pool.query<{ views: string }>(
        "SELECT coalesce(sum(views), 0) AS views FROM item_views_hourly WHERE item_id = $1",
        [itemId],
      );

      return reply
        .code(200)
        .send({ itemId, views: Number(results.rows[0].views) });
    },
  );
}
