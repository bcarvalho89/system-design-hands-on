import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Queue } from "bullmq";
import type pg from "pg";
import { isDeepStrictEqual } from "node:util";
import { enqueuePayment, type PaymentCaptured } from "../payments.ts";
import { reserveMessage } from "../idempotency.ts";

type PaymentHeaders = { "idempotency-key": string };
type PaymentRoutesOptions = { queue: Queue<PaymentCaptured>; pool: pg.Pool };

type PaymentBody = Pick<
  PaymentCaptured,
  "customerAccount" | "merchantAccount" | "amountCents"
>;

const paymentSchema = {
  headers: {
    type: "object",
    required: ["idempotency-key"],
    properties: {
      "idempotency-key": { type: "string", minLength: 1, maxLength: 255 },
    },
  },
  body: {
    type: "object",
    additionalProperties: false,
    required: ["customerAccount", "merchantAccount", "amountCents"],
    properties: {
      customerAccount: { type: "string", minLength: 1 },
      merchantAccount: { type: "string", minLength: 1 },
      amountCents: { type: "integer", minimum: 1 },
    },
  },
};

export async function paymentRoutes(
  app: FastifyInstance,
  { queue, pool }: PaymentRoutesOptions,
) {
  app.post<{ Body: PaymentBody; Headers: PaymentHeaders }>(
    "/payments",
    { schema: paymentSchema },
    async (request, reply) => {
      const candidate: PaymentCaptured = {
        ...request.body,
        messageId: randomUUID(),
        paymentId: `pay_${randomUUID().slice(0, 8)}`,
      };

      const message = await reserveMessage(
        pool,
        request.headers["idempotency-key"],
        candidate,
      );

      const { messageId, paymentId, ...storedBody } = message;

      if (!isDeepStrictEqual(request.body, storedBody)) {
        return reply
          .code(422)
          .send({
            message:
              "Idempotency-Key was already used with a different request",
          });
      }

      await enqueuePayment(queue, message);

      return reply.code(202).send({ paymentId });
    },
  );
}
