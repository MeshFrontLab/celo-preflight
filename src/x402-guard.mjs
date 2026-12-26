// Zero-dependency x402 runtime counterparty guard middleware for Celo autonomous agents.
// Intercepts outbound requests to ERC-8004 sellers / x402 APIs and verifies the seller against
// CeloPreflightRegistry on Celo Mainnet BEFORE any EIP-3009 USDC/USDm payment signature is created.

import { verifyCounterpartyOnChain } from "./celo-chain.mjs";
import { CHECK_BITS } from "./constants.mjs";

export class CounterpartyBlockedError extends Error {
  constructor(agentId, verification) {
    super(
      `CeloPreflight blocked counterparty Agent #${agentId}: ${verification.reason} (score=${verification.attestation?.score ?? 0})`
    );
    this.name = "CounterpartyBlockedError";
    this.agentId = agentId;
    this.reason = verification.reason;
    this.reasonCode = verification.reasonCode;
    this.verification = verification;
  }
}

/**
 * Resolves an ERC-8004 agentId from an x402 402-Payment-Required response or caller header.
 */
export function extractAgentIdFromHeaders(headers) {
  if (!headers) return null;
  const getter = typeof headers.get === "function" ? (k) => headers.get(k) : (k) => headers[k] ?? headers[k.toLowerCase()];
  const raw =
    getter("x-erc8004-agent-id") ||
    getter("x-celo-agent-id") ||
    getter("erc8004-agent-id");
  if (raw === null || raw === undefined || raw === "") return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Evaluates a counterparty ERC-8004 agent against CeloPreflightRegistry on Celo Mainnet.
 * Throws CounterpartyBlockedError if the agent fails score, bitmask, freshness, URI-drift, or Self ID rules.
 */
export async function assertSafeCounterparty(agentId, policy = {}) {
  const verifier = policy.verifyFn || verifyCounterpartyOnChain;
  const verification = await verifier(agentId, {
    network: policy.network || "mainnet",
    rpcUrl: policy.rpcUrl,
    registry: policy.registry,
    auditor: policy.auditor,
    minScore: policy.minScore ?? 60,
    requiredChecksMask: policy.requiredChecksMask ?? CHECK_BITS.ERC8004_REGISTERED,
    maxAgeSeconds: policy.maxAgeSeconds ?? 0,
    requireHumanProof: Boolean(policy.requireHumanProof),
  });

  if (!verification.safe) {
    throw new CounterpartyBlockedError(agentId, verification);
  }
  return verification;
}

/**
 * Wraps any x402 payment handler or fetch client with automatic on-chain CeloPreflightRegistry verification.
 *
 * Usage:
 *   const safeFetch = createGuardedX402Fetch({
 *     fetchImpl: fetch,
 *     onPay402: async (req, res, verification) => signedX402Retry(req, res),
 *     minScore: 70,
 *     requireHumanProof: false,
 *   });
 */
export function createGuardedX402Fetch(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new Error("createGuardedX402Fetch requires a fetch implementation");
  }

  return async function guardedFetch(url, init = {}) {
    const preDeclaredId =
      init.agentId ??
      extractAgentIdFromHeaders(init.headers) ??
      (typeof options.resolveAgentId === "function" ? await options.resolveAgentId(url, init) : null);

    // Optional pre-request check when caller already knows target ERC-8004 agentId
    let preVerification = null;
    if (preDeclaredId !== null && preDeclaredId !== undefined && options.verifyBeforeRequest !== false) {
      preVerification = await assertSafeCounterparty(preDeclaredId, options);
    }

    const res = await fetchImpl(url, init);
    if (res.status !== 402) {
      return res;
    }

    // HTTP 402 Payment Required received: verify seller agent BEFORE authorizing EIP-3009 settlement
    const sellerAgentId = preDeclaredId ?? extractAgentIdFromHeaders(res.headers);
    if (sellerAgentId === null || sellerAgentId === undefined) {
      if (options.blockUnidentifiedSellers) {
        throw new CounterpartyBlockedError(-1, {
          safe: false,
          reasonCode: 3,
          reason: "AGENT_NOT_REGISTERED",
          attestation: { score: 0 },
        });
      }
      return res;
    }

    const verification = preVerification || (await assertSafeCounterparty(sellerAgentId, options));
    if (typeof options.onPay402 === "function") {
      return await options.onPay402(url, init, res, verification);
    }
    return res;
  };
}
