import type { FastifyInstance } from "fastify";
import type pg from "pg";

type ViewRoutesOptions = { pool: pg.Pool };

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
  { pool }: ViewRoutesOptions,
) {
  app.post<{ Body: { itemId: number } }>(
    "/views",
    {
      schema: viewPostSchema,
    },
    async (request, reply) => {
      const { itemId } = request.body;

      await pool.query("INSERT INTO views (item_id) VALUES ($1)", [itemId]);
      return reply.code(202).send({ itemId });
    },
  );

  app.get<{ Params: { itemId: number } }>(
    "/items/:itemId/views",
    {
      schema: viewsGetSchema,
    },
    async (request, reply) => {
      const { itemId } = request.params;

      const results = await pool.query(
        "SELECT count(*) FROM views WHERE item_id = $1",
        [itemId],
      );

      return reply
        .code(200)
        .send({ itemId, views: Number(results.rows[0].count) });
    },
  );
}
