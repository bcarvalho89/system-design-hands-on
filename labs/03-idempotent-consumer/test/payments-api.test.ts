import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { setupApi } from "./helpers.ts";

const body = {
  customerAccount: "customer:test",
  merchantAccount: "merchant:test",
  amountCents: 10_000,
};

test("a new key returns 202 with a paymentId and enqueues one job", async (t) => {
  const { postPayment, countJobs } = await setupApi(t);

  const response = await postPayment(randomUUID(), body);

  assert.equal(response.statusCode, 202);
  assert.match(response.json().paymentId, /^pay_/);
  assert.equal(await countJobs(), 1);
});

test("the same key and body twice return the same paymentId", async (t) => {
  const { postPayment, countJobs } = await setupApi(t);
  const key = randomUUID();

  const firstResponse = await postPayment(key, body);
  const secondResponse = await postPayment(key, body);

  assert.equal(firstResponse.statusCode, 202);
  assert.equal(secondResponse.statusCode, 202);

  assert.equal(firstResponse.json().paymentId, secondResponse.json().paymentId);

  // The API re-enqueues the stored message; the worker drops the duplicate by messageId.
  assert.equal(await countJobs(), 2);
});

test("the same key with a different body returns 422", async (t) => {
  const { postPayment } = await setupApi(t);
  const key = randomUUID();

  const firstResponse = await postPayment(key, body);
  const secondResponse = await postPayment(key, {
    ...body,
    amountCents: 20_000,
  });

  assert.equal(firstResponse.statusCode, 202);
  assert.equal(secondResponse.statusCode, 422);
});

test("a request without Idempotency-Key returns 400", async (t) => {
  const { postPayment } = await setupApi(t);

  const response = await postPayment(undefined, body);

  assert.equal(response.statusCode, 400);
});
