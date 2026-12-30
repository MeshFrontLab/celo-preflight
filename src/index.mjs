// Public zero-dependency SDK entrypoint for @meshfront/celo-preflight.

import { NETWORKS, CHECK_BITS, CHECK_LABELS, REASON_CODES, decodeChecksBitmap } from "./constants.mjs";
import { keccak256 } from "./abi.mjs";
import {
  resolveNetwork,
  getChainStatus,
  fetchOnChainAgentIdentity,
  verifyCounterpartyOnChain,
  fetchCanonicalAttestation,
  inspectRegistryLiveIdentity,
  verifySkillPackageOnChain,
  getRegistryCounters,
} from "./celo-chain.mjs";
import { resolveAgentUri, validateErc8004Manifest, probeEndpoints, hashCanonicalObject } from "./manifest.mjs";
import { fetchVet402Check } from "./vet402.mjs";
import { auditRepository } from "./repo-audit.mjs";
import {
  CounterpartyBlockedError,
  extractAgentIdFromHeaders,
  assertSafeCounterparty,
  createGuardedX402Fetch,
} from "./x402-guard.mjs";
import {
  detectPqCapabilities,
  generateWotsKeyPair,
  signWots,
  verifyWots,
  generateHybridSigningKeys,
  signHybridWotsReceipt,
  verifyHybridWotsReceipt,
  signHybridMlDsaReceipt,
  verifyHybridMlDsaReceipt,
  encryptHybridHndl,
  decryptHybridHndl,
  evaluatePqReadiness,
  checkPqPayloadBudget,
} from "./pq-security.mjs";

export {
  NETWORKS,
  CHECK_BITS,
  CHECK_LABELS,
  REASON_CODES,
  decodeChecksBitmap,
  keccak256,
  resolveNetwork,
  getChainStatus,
  fetchOnChainAgentIdentity,
  verifyCounterpartyOnChain,
  fetchCanonicalAttestation,
  inspectRegistryLiveIdentity,
  verifySkillPackageOnChain,
  getRegistryCounters,
  resolveAgentUri,
  validateErc8004Manifest,
  probeEndpoints,
  fetchVet402Check,
  hashCanonicalObject,
  auditRepository,
  CounterpartyBlockedError,
  extractAgentIdFromHeaders,
  assertSafeCounterparty,
  createGuardedX402Fetch,
  detectPqCapabilities,
  generateWotsKeyPair,
  signWots,
  verifyWots,
  generateHybridSigningKeys,
  signHybridWotsReceipt,
  verifyHybridWotsReceipt,
  signHybridMlDsaReceipt,
  verifyHybridMlDsaReceipt,
  encryptHybridHndl,
  decryptHybridHndl,
  evaluatePqReadiness,
  checkPqPayloadBudget,
};

/**
 * Runs a complete preflight audit of an on-chain Celo ERC-8004 agent:
 * 1. Reads live owner & tokenURI from ERC-8004 Identity Registry on Celo
 * 2. Checks SelfAgentRegistry (SAID) human proof & Celo Agent Visa holdings
 * 3. Fetches/decodes tokenURI (https, ipfs, data:base64, data:gzip+base64)
 * 4. Validates EIP-8004 registration-v1 schema & catches broken/placeholder URIs
 * 5. Probes declared A2A / MCP / x402 endpoints
 * 6. Computes deterministic checksBitmap, score (0-100), manifestHash, and reportHash
 */
export async function auditAgentOnChain(agentId, options = {}) {
  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const identity = await fetchOnChainAgentIdentity(agentId, options);

  if (!identity.registered) {
    const report = {
      network: net.name,
      chainId: net.chainId,
      agentId: Number(agentId),
      registered: false,
      owner: null,
      tokenURI: null,
      humanBacked: false,
      hasAgentVisa: false,
      checksBitmap: 0,
      checks: [],
      score: 0,
      manifestHash: "0x" + "0".repeat(64),
      findings: [{ severity: "error", code: "NOT_REGISTERED", message: `Agent #${agentId} is not registered in ${net.contracts.erc8004Identity}` }],
      manifest: null,
      endpointProbes: null,
    };
    return { ...report, reportHash: hashCanonicalObject(report) };
  }

  let checksBitmap = CHECK_BITS.ERC8004_REGISTERED;
  if (identity.humanBacked) checksBitmap |= CHECK_BITS.SELF_HUMAN_BACKED;
  if (identity.hasAgentVisa) checksBitmap |= CHECK_BITS.AGENT_VISA_HOLDER;

  const uriResolution = await resolveAgentUri(identity.tokenURI, {
    offline: options.offline,
    timeoutMs: options.timeoutMs || 8000,
  });

  const findings = [...uriResolution.findings];
  let schemaResult = { valid: false, findings: [], endpoints: [], x402Declared: false };
  let endpointProbes = null;

  if (uriResolution.ok && uriResolution.manifest) {
    checksBitmap |= CHECK_BITS.URI_PAYLOAD_DECODABLE;
    schemaResult = validateErc8004Manifest(uriResolution.manifest, agentId, net.chainId);
    findings.push(...schemaResult.findings);
    if (schemaResult.valid) {
      checksBitmap |= CHECK_BITS.URI_SCHEMA_VALID;
    }

    if (!options.offline && !options.skipProbes && schemaResult.endpoints.length > 0) {
      const vet402ApiKey = options.vet402ApiKey ?? process.env.VET402_API_KEY;
      const probeOptions = {
        timeoutMs: options.probeTimeoutMs || 6000,
        maxProbes: options.maxProbes || 4,
      };
      if (options.fetchImpl) probeOptions.fetchImpl = options.fetchImpl;
      if (vet402ApiKey) probeOptions.vet402ApiKey = vet402ApiKey;
      if (options.vet402TimeoutMs) probeOptions.vet402TimeoutMs = options.vet402TimeoutMs;
      endpointProbes = await probeEndpoints(schemaResult.endpoints, probeOptions);
      if (endpointProbes.anyReachable) {
        checksBitmap |= CHECK_BITS.ENDPOINTS_REACHABLE;
      } else {
        findings.push({
          severity: "warn",
          code: "ENDPOINTS_UNREACHABLE",
          message: `None of the ${endpointProbes.probed} declared service endpoints responded cleanly`,
        });
      }
      if (endpointProbes.x402Verified || schemaResult.x402Declared) {
        checksBitmap |= CHECK_BITS.X402_COMPLIANT;
      }
    } else if (schemaResult.x402Declared) {
      checksBitmap |= CHECK_BITS.X402_COMPLIANT;
    }
  }

  // Deterministic 0-100 score reflecting real verifiable hygiene signals
  let score = 15; // Baseline for being registered on ERC-8004
  if (checksBitmap & CHECK_BITS.URI_PAYLOAD_DECODABLE) score += 25;
  if (checksBitmap & CHECK_BITS.URI_SCHEMA_VALID) score += 20;
  if (checksBitmap & CHECK_BITS.ENDPOINTS_REACHABLE) score += 15;
  if (checksBitmap & CHECK_BITS.X402_COMPLIANT) score += 10;
  if (checksBitmap & CHECK_BITS.SELF_HUMAN_BACKED) score += 10;
  if (checksBitmap & CHECK_BITS.AGENT_VISA_HOLDER) score += 5;

  const warningCount = findings.filter((f) => f.severity === "warn").length;
  const errorCount = findings.filter((f) => f.severity === "error").length;
  score = Math.max(0, Math.min(100, score - errorCount * 10 - warningCount * 2));

  const coreReport = {
    network: net.name,
    chainId: net.chainId,
    agentId: Number(agentId),
    registered: true,
    owner: identity.owner,
    tokenURI: identity.tokenURI.length > 220 ? identity.tokenURI.slice(0, 220) + "..." : identity.tokenURI,
    uriHash: keccak256(identity.tokenURI),
    uriScheme: uriResolution.scheme,
    humanBacked: identity.humanBacked,
    hasAgentVisa: identity.hasAgentVisa,
    agentName: uriResolution.manifest?.name || null,
    checksBitmap,
    checks: decodeChecksBitmap(checksBitmap),
    score,
    manifestHash: uriResolution.manifestHash,
    endpointsCount: schemaResult.endpoints.length,
    endpointProbes,
    findings,
  };

  return {
    ...coreReport,
    reportHash: hashCanonicalObject(coreReport),
    manifest: uriResolution.manifest,
  };
}
