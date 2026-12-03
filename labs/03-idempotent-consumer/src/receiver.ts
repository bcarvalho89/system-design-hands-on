import { createServer } from 'node:http';
import { config } from './config.ts';
import { verifyWebhook } from './webhook-signature.ts';

const seenEvents = new Set<string>();

const server = createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();

  const timestamp = Number(request.headers['webhook-timestamp']);
  const signature = String(request.headers['webhook-signature']);

  if (!verifyWebhook(body, timestamp, signature, config.webhookSecret)) {
    console.log('invalid signature, refused');
    response.writeHead(401).end();
    return;
  }

  const { eventId, paymentId } = JSON.parse(body);
  console.log(`${seenEvents.has(eventId) ? 'duplicate, skipped' : 'received'} ${eventId} ${paymentId}`);
  seenEvents.add(eventId);
  response.writeHead(204).end();
});

const { port } = new URL(config.webhookUrl);
server.listen(Number(port), '127.0.0.1', () => console.log(`receiver listening on ${port}`));
