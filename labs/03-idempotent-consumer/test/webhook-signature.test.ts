import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signWebhook, verifyWebhook } from '../src/webhook-signature.ts';

const bodyContent = { eventId: 'evt_1', event: 'payment.confirmed', paymentId: 'pay_1', amountCents: 10_000 };

const secret = 'test-secret';
const body = JSON.stringify(bodyContent);
const timestamp = 1_800_000_000;

test('a signature made with the same secret is accepted', () => {
  const signature = signWebhook(body, timestamp, secret);

  assert.equal(verifyWebhook(body, timestamp, signature, secret, timestamp), true);
});

test('a tampered body is refused', () => {
  const signature = signWebhook(body, timestamp, secret);
  const tamperedBody = JSON.stringify({...bodyContent, amountCents: 20_000});

  assert.equal(verifyWebhook(tamperedBody, timestamp, signature, secret, timestamp), false);
});

test('a timestamp older than 300 s is refused', () => {
  const signature = signWebhook(body, timestamp, secret);

  assert.equal(verifyWebhook(body, timestamp, signature, secret, timestamp + 301), false);
  assert.equal(verifyWebhook(body, timestamp, signature, secret, timestamp + 300), true);
});

test('a signature made with another secret is refused', () => {
  const signature = signWebhook(body, timestamp, 'other-secret');

  assert.equal(verifyWebhook(body, timestamp, signature, secret, timestamp), false);
});
