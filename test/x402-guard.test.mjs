import test from "node:test";
import assert from "node:assert/strict";
import {
  createGuardedX402Fetch,
  assertSafeCounterparty,
  CounterpartyBlockedError,
  extractAgentIdFromHeaders,
} from "../src/x402-guard.mjs";

test("x402-guard allows safe verified Celo counterparty and invokes onPay402", async () => {
  let paid = false;
  const guarded = createGuardedX402Fetch({
    verifyFn: async (id) => ({
      safe: true,
      reasonCode: 0,
      reason: "OK",
      attestation: { score: 85, agentId: id },
    }),
    fetchImpl: async () => ({
      status: 402,
      headers: new Headers({ "x-erc8004-agent-id": "10", "payment-required": "usdc:0.01" }),
    }),
    onPay402: async (_url, _init, _res, verification) => {
      paid = true;
      return { status: 200, verifiedScore: verification.attestation.score };
    },
  });

  const out = await guarded("https://celofx.example/api/quote");
  assert.equal(paid, true);
  assert.equal(out.status, 200);
  assert.equal(out.verifiedScore, 85);
});

test("x402-guard blocks payment on URI_DRIFT or SCORE_TOO_LOW before onPay402 executes", async () => {
  let paid = false;
  const guarded = createGuardedX402Fetch({
    verifyFn: async () => ({
      safe: false,
      reasonCode: 5,
      reason: "URI_DRIFT",
      attestation: { score: 85 },
    }),
    fetchImpl: async () => ({
      status: 402,
      headers: new Headers({ "x-erc8004-agent-id": "3" }),
    }),
    onPay402: async () => {
      paid = true;
      return { status: 200 };
    },
  });

  await assert.rejects(
    () => guarded("https://broken-agent.example/paid"),
    (err) => err instanceof CounterpartyBlockedError && err.reason === "URI_DRIFT" && err.reasonCode === 5
  );
  assert.equal(paid, false);
});

test("extractAgentIdFromHeaders and blockUnidentifiedSellers enforce strict identity policy", async () => {
  assert.equal(extractAgentIdFromHeaders(new Headers({ "x-celo-agent-id": "10370" })), 10370);
  assert.equal(extractAgentIdFromHeaders(new Headers({})), null);

  const guarded = createGuardedX402Fetch({
    blockUnidentifiedSellers: true,
    fetchImpl: async () => ({ status: 402, headers: new Headers({}) }),
  });

  await assert.rejects(
    () => guarded("https://anonymous-seller.example/paid"),
    (err) => err instanceof CounterpartyBlockedError && err.reason === "AGENT_NOT_REGISTERED"
  );

  await assert.rejects(
    () =>
      assertSafeCounterparty(3, {
        verifyFn: async () => ({ safe: false, reasonCode: 7, reason: "SCORE_TOO_LOW", attestation: { score: 0 } }),
      }),
    (err) => err instanceof CounterpartyBlockedError && err.reason === "SCORE_TOO_LOW"
  );
});
