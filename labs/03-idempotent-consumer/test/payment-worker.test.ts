import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPayment, setup } from './helpers.ts';

test('a payment is recorded as one debit and one credit', async (t) => {
  const { process, ledgerAmounts } = await setup(t);
  const payment = newPayment();

  await process(payment);

  assert.deepEqual(await ledgerAmounts(payment.paymentId), [-10_000, 10_000]);
});

test('the same message delivered twice is recorded once', async (t) => {
  const { process, ledgerAmounts } = await setup(t);
  const payment = newPayment();

  await process(payment);
  await process(payment);

  assert.deepEqual(await ledgerAmounts(payment.paymentId), [-10_000, 10_000]);
});

test('a payment is recorded on the 5th attempt when the gateway fails 4 times', async (t) => {
  const { countDeadLetters, ledgerAmounts, process } = await setup(t, { gatewayFailures: 4});

  const payment = newPayment();
  await process(payment);

  assert.deepEqual(await ledgerAmounts(payment.paymentId), [-10_000, 10_000]);
  assert.equal(await countDeadLetters(), 0);
});

test('a payment goes to the DLQ after 5 attempts when the gateway fails 5 times', async (t) => {
  const { process, ledgerAmounts, waitForDeadLetter } = await setup(t, { gatewayFailures: 5 });
  const payment = newPayment();

  await assert.rejects(process(payment), /gateway timeout/);

  assert.deepEqual(await ledgerAmounts(payment.paymentId), []);
  assert.deepEqual(await waitForDeadLetter(payment.messageId), { message: payment, reason: 'gateway timeout', attempts: 5 });
});

test('an invalid amount goes to the DLQ after 1 attempt', async (t) => {
  const { process, ledgerAmounts, waitForDeadLetter } = await setup(t);
  const payment = newPayment({amountCents: -10_000});

  await assert.rejects(process(payment), /invalid amount: -10000/);

  assert.deepEqual(await ledgerAmounts(payment.paymentId), []);
  assert.deepEqual(await waitForDeadLetter(payment.messageId), { message: payment, reason: 'invalid amount: -10000', attempts: 1 });
});
