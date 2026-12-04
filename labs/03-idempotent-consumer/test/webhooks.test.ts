import { test } from "node:test";
import assert from "node:assert/strict";
import { newPayment, setup, setupWebhooks, startReceiver } from "./helpers.ts";

test("a webhook is delivered on the first attempt when the receiver is up", async (t) => {
  const receiver = await startReceiver(t);
  const { deliver } = await setupWebhooks(t, receiver.url);

  await deliver(newPayment());

  assert.equal(receiver.calls(), 1);
});

test("a webhook is retried until the receiver is back", async (t) => {
  const receiver = await startReceiver(t, 5);
  const { deliver } = await setupWebhooks(t, receiver.url);

  await deliver(newPayment());

  assert.equal(receiver.calls(), 6);
});

test("a payment takes one attempt when the receiver is down", async (t) => {
  const { process, ledgerAmounts } = await setup(t);

  const payment = newPayment();
  const attempts = await process(payment);

  const receiver = await startReceiver(t);
  const { deliver } = await setupWebhooks(t, receiver.url);
  await deliver(payment);

  assert.equal(attempts, 1);

  assert.deepEqual(await ledgerAmounts(payment.paymentId), [-10_000, 10_000]);
});
