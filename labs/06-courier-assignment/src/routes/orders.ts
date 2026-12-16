import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { orders } from '../schema.ts';

const acceptOrderSchema = {
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'integer', minimum: 1 } },
  },
  body: {
    type: 'object',
    required: ['courierId'],
    properties: { courierId: { type: 'integer', minimum: 1 } },
  },
};

type AcceptOrderRequest = {
  Params: { id: number };
  Body: { courierId: number };
};

export async function orderRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.post('/orders', async (request, reply) => {
    const [order] = await db.insert(orders).values({}).returning();
    return reply.code(201).send(order);
  });

  app.post<AcceptOrderRequest>(
    '/orders/:id/accept',
    { schema: acceptOrderSchema },
    async (request, reply) => {
      const { id } = request.params;
      const { courierId } = request.body;

      const [order] = await db.select().from(orders).where(eq(orders.id, id))

      if(!order) {
        return reply.code(404).send({ error: 'Order not found'});
      }

      if(order.status !== 'ready') {
        return reply.code(409).send({ error: 'Courier already assigned' })
      }

      const [orderUpdated] = await db.update(orders).set({ courierId, status: 'assigned' }).where(eq(orders.id, id)).returning();

      return orderUpdated;
    },
  );
}
