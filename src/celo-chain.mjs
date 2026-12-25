// Pure-fetch Celo JSON-RPC client (zero dependencies) for reading ERC-8004, Self Agent ID,
// Celo Agent Visa, bytecode verification, and CeloPreflightRegistry state.

import { NETWORKS, REASON_CODES, decodeChecksBitmap } from "./constants.mjs";
import {
  functionSelector,
  encodeUint256,
  encodeAddress,
  encodeBool,
  encodeBytes32,
  encodeStringData,
  decodeAddressWord,
  decodeUintWord,
  decodeStringResult,
  decodeVerifyCounterpartyResult,
  decodeAgentAttestationWords,
  decodeInspectLiveAgentIdentityResult,
  strip0x,
  readWord,
  decodeBoolWord,
} from "./abi.mjs";

const SEL = {
  ownerOf: functionSelector("ownerOf(uint256)"),
  tokenURI: functionSelector("tokenURI(uint256)"),
  balanceOf: functionSelector("balanceOf(address)"),
  verifyCounterparty: functionSelector("verifyCounterparty(uint256,uint8,uint32,uint64,bool)"),
  verifyCounterpartyByAuditor: functionSelector("verifyCounterpartyByAuditor(uint256,address,uint8,uint32,uint64,bool)"),
  getCanonicalAgentAttestation: functionSelector("getCanonicalAgentAttestation(uint256)"),
  inspectLiveAgentIdentity: functionSelector("inspectLiveAgentIdentity(uint256)"),
  verifySkillPackage: functionSelector("verifySkillPackage(string,bytes32,uint8,uint32)"),
  totalAgentAttestations: functionSelector("totalAgentAttestations()"),
  totalSkillAttestations: functionSelector("totalSkillAttestations()"),
};

export function resolveNetwork(networkName = "mainnet", rpcOverride) {
  const base = NETWORKS[networkName] || NETWORKS.mainnet;
  return {
    ...base,
    rpcUrl: rpcOverride || (networkName === "sepolia" ? process.env.CELO_SEPOLIA_RPC_URL : process.env.CELO_RPC_URL) || base.rpcUrl,
  };
}

export async function rpcCall(rpcUrl, method, params = [], timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) {
      const err = new Error(json.error.message || "JSON-RPC error");
      err.code = json.error.code;
      err.data = json.error.data;
      throw err;
    }
    return json.result;
  } finally {
    clearTimeout(timer);
  }
}

export async function ethCallSafe(rpcUrl, to, data) {
  try {
    const result = await rpcCall(rpcUrl, "eth_call", [{ to, data }, "latest"]);
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function getCodeSize(rpcUrl, address) {
  const code = await rpcCall(rpcUrl, "eth_getCode", [address, "latest"]);
  if (!code || code === "0x") return 0;
  return (code.length - 2) / 2;
}

export async function getChainStatus(networkName = "mainnet", rpcOverride) {
  const net = resolveNetwork(networkName, rpcOverride);
  const [chainHex, blockHex] = await Promise.all([
    rpcCall(net.rpcUrl, "eth_chainId"),
    rpcCall(net.rpcUrl, "eth_blockNumber"),
  ]);
  return {
    network: net.name,
    rpcUrl: net.rpcUrl,
    chainId: Number(BigInt(chainHex)),
    blockNumber: Number(BigInt(blockHex)),
  };
}

export async function fetchOnChainAgentIdentity(agentId, options = {}) {
  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const idArg = encodeUint256(agentId);

  const ownerRes = await ethCallSafe(net.rpcUrl, net.contracts.erc8004Identity, SEL.ownerOf + idArg);
  if (!ownerRes.ok || !ownerRes.result || ownerRes.result === "0x") {
    return {
      network: net.name,
      chainId: net.chainId,
      agentId: Number(agentId),
      registered: false,
      owner: null,
      tokenURI: null,
      humanBacked: false,
      selfAgentBalance: 0,
      hasAgentVisa: false,
      agentVisaBalance: 0,
    };
  }

  const owner = decodeAddressWord(strip0x(ownerRes.result));
  const uriRes = await ethCallSafe(net.rpcUrl, net.contracts.erc8004Identity, SEL.tokenURI + idArg);
  const tokenURI = uriRes.ok && uriRes.result && uriRes.result !== "0x" ? decodeStringResult(uriRes.result) : "";

  const ownerArg = encodeAddress(owner);
  const [selfBalRes, visaBalRes] = await Promise.all([
    net.contracts.selfAgentRegistry && net.contracts.selfAgentRegistry !== "0x0000000000000000000000000000000000000000"
      ? ethCallSafe(net.rpcUrl, net.contracts.selfAgentRegistry, SEL.balanceOf + ownerArg)
      : Promise.resolve({ ok: false }),
    net.contracts.celoAgentVisa && net.contracts.celoAgentVisa !== "0x0000000000000000000000000000000000000000"
      ? ethCallSafe(net.rpcUrl, net.contracts.celoAgentVisa, SEL.balanceOf + ownerArg)
      : Promise.resolve({ ok: false }),
  ]);

  const selfAgentBalance = selfBalRes.ok && selfBalRes.result !== "0x" ? Number(decodeUintWord(strip0x(selfBalRes.result))) : 0;
  const agentVisaBalance = visaBalRes.ok && visaBalRes.result !== "0x" ? Number(decodeUintWord(strip0x(visaBalRes.result))) : 0;

  return {
    network: net.name,
    chainId: net.chainId,
    agentId: Number(agentId),
    registered: true,
    owner,
    tokenURI,
    humanBacked: selfAgentBalance > 0,
    selfAgentBalance,
    hasAgentVisa: agentVisaBalance > 0,
    agentVisaBalance,
  };
}

export async function verifyCounterpartyOnChain(agentId, options = {}) {
  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const registry = options.registry || net.preflightRegistry;
  if (!registry) {
    throw new Error("CeloPreflightRegistry address not configured. Pass --registry <0x...> or set CELO_PREFLIGHT_REGISTRY.");
  }

  const minScore = options.minScore ?? 60;
  const requiredChecksMask = options.requiredChecksMask ?? 0;
  const maxAgeSeconds = options.maxAgeSeconds ?? 0;
  const requireHumanProof = Boolean(options.requireHumanProof);

  const calldata = options.auditor
    ? SEL.verifyCounterpartyByAuditor +
      encodeUint256(agentId) +
      encodeAddress(options.auditor) +
      encodeUint256(minScore) +
      encodeUint256(requiredChecksMask) +
      encodeUint256(maxAgeSeconds) +
      encodeBool(requireHumanProof)
    : SEL.verifyCounterparty +
      encodeUint256(agentId) +
      encodeUint256(minScore) +
      encodeUint256(requiredChecksMask) +
      encodeUint256(maxAgeSeconds) +
      encodeBool(requireHumanProof);

  const res = await ethCallSafe(net.rpcUrl, registry, calldata);
  if (!res.ok) throw new Error(`verifyCounterparty call failed: ${res.error}`);

  const decoded = decodeVerifyCounterpartyResult(res.result);
  return {
    network: net.name,
    chainId: net.chainId,
    registry,
    agentId: Number(agentId),
    safe: decoded.safe,
    reasonCode: decoded.reasonCode,
    reason: REASON_CODES[decoded.reasonCode] || "UNKNOWN",
    attestation: {
      ...decoded.attestation,
      checks: decodeChecksBitmap(decoded.attestation.checksBitmap),
    },
  };
}

export async function fetchCanonicalAttestation(agentId, options = {}) {
  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const registry = options.registry || net.preflightRegistry;
  if (!registry) throw new Error("CeloPreflightRegistry address not configured.");

  const res = await ethCallSafe(net.rpcUrl, registry, SEL.getCanonicalAgentAttestation + encodeUint256(agentId));
  if (!res.ok) throw new Error(`getCanonicalAgentAttestation failed: ${res.error}`);
  const att = decodeAgentAttestationWords(strip0x(res.result), 0);
  return {
    ...att,
    checks: decodeChecksBitmap(att.checksBitmap),
  };
}

export async function inspectRegistryLiveIdentity(agentId, options = {}) {
  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const registry = options.registry || net.preflightRegistry;
  if (!registry) throw new Error("CeloPreflightRegistry address not configured.");

  const res = await ethCallSafe(net.rpcUrl, registry, SEL.inspectLiveAgentIdentity + encodeUint256(agentId));
  if (!res.ok) throw new Error(`inspectLiveAgentIdentity failed: ${res.error}`);
  return decodeInspectLiveAgentIdentityResult(res.result);
}

export async function verifySkillPackageOnChain(skillIdentifier, options = {}) {
  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const registry = options.registry || net.preflightRegistry;
  if (!registry) throw new Error("CeloPreflightRegistry address not configured.");

  const expectedHash = options.expectedContentHash || "0x" + "0".repeat(64);
  const minScore = options.minScore ?? 60;
  const requiredChecksMask = options.requiredChecksMask ?? 0;

  // ABI encoding for verifySkillPackage(string,bytes32,uint8,uint32)
  // Word 0: offset to string = 128 (0x80)
  // Word 1: expectedContentHash
  // Word 2: minScore
  // Word 3: requiredChecksMask
  // Word 4+: string data
  const calldata =
    SEL.verifySkillPackage +
    encodeUint256(128) +
    encodeBytes32(expectedHash) +
    encodeUint256(minScore) +
    encodeUint256(requiredChecksMask) +
    encodeStringData(skillIdentifier);

  const res = await ethCallSafe(net.rpcUrl, registry, calldata);
  if (!res.ok) throw new Error(`verifySkillPackage failed: ${res.error}`);
  const data = strip0x(res.result);
  const valid = decodeBoolWord(readWord(data, 0));
  const tupleOffsetWords = Number(decodeUintWord(readWord(data, 1))) / 32;
  const auditor = decodeAddressWord(readWord(data, tupleOffsetWords + 0));
  const contentHash = "0x" + readWord(data, tupleOffsetWords + 1);
  const reportHash = "0x" + readWord(data, tupleOffsetWords + 2);
  const checksBitmap = Number(decodeUintWord(readWord(data, tupleOffsetWords + 3)));
  const score = Number(decodeUintWord(readWord(data, tupleOffsetWords + 4)));
  const attestedAt = Number(decodeUintWord(readWord(data, tupleOffsetWords + 5)));
  const revoked = decodeBoolWord(readWord(data, tupleOffsetWords + 6));

  return {
    valid,
    skillIdentifier,
    attestation: {
      auditor,
      contentHash,
      reportHash,
      checksBitmap,
      checks: decodeChecksBitmap(checksBitmap),
      score,
      attestedAt,
      revoked,
    },
  };
}

export async function getRegistryCounters(options = {}) {
  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const registry = options.registry || net.preflightRegistry;
  if (!registry) throw new Error("CeloPreflightRegistry address not configured.");
  const [agentsRes, skillsRes] = await Promise.all([
    ethCallSafe(net.rpcUrl, registry, SEL.totalAgentAttestations),
    ethCallSafe(net.rpcUrl, registry, SEL.totalSkillAttestations),
  ]);
  return {
    totalAgentAttestations: agentsRes.ok ? Number(decodeUintWord(strip0x(agentsRes.result))) : 0,
    totalSkillAttestations: skillsRes.ok ? Number(decodeUintWord(strip0x(skillsRes.result))) : 0,
  };
}
