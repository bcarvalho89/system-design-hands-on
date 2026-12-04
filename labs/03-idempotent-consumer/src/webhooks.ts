import { Worker, type Queue } from 'bullmq';
import type { Redis } from 'ioredis';

import type { PaymentCaptured } from "./payments.ts";
import { config } from "./config.ts";
import { signWebhook } from "./webhook-signature.ts";

export const WEBHOOKS_QUEUE = 'webhooks';

const WEBHOOK_TIMEOUT_MS = 2000;
const WEBHOOK_MAX_ATTEMPTS = 8;
const WEBHOOK_BACKOFF_MS = 1000;

export async function sendWebhook(message: PaymentCaptured, url = config.webhookUrl): Promise<void> {
  const body = JSON.stringify({
    eventId: `evt_${message.messageId}`,
    event: "payment.confirmed",
    paymentId: message.paymentId,
    amountCents: message.amountCents,
  });
  const timestamp = Math.floor(Date.now() / 1000);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "webhook-timestamp": String(timestamp),
      "webhook-signature": signWebhook(body, timestamp, config.webhookSecret),
    },
    body,
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  });

  if (!response.ok) throw new Error(`webhook failed with status ${response.status}`);
}

export function enqueueWebhook(
  queue: Queue<PaymentCaptured>,
  message: PaymentCaptured,
  backoffMs = WEBHOOK_BACKOFF_MS,
) {
  return queue.add('payment-confirmed', message, {
    attempts: WEBHOOK_MAX_ATTEMPTS,
    backoff: { type: 'exponential', delay: backoffMs, jitter: 0.5 },
  });
}

export function buildWebhookWorker(connection: Redis, queueName: string, url = config.webhookUrl) {
  const worker = new Worker<PaymentCaptured>(
    queueName,
    async (job) => {
      console.log(`${new Date().toISOString()} webhook job ${job.id}: attempt ${job.attemptsMade + 1}`);
      await sendWebhook(job.data, url);
    },
    { connection },
  );

  worker.on('failed', (job, err) => console.log(`webhook job ${job?.id} failed: ${err.message}`));
  return worker;
}