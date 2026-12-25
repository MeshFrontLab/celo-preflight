// Canonical Celo network constants, bitmask definitions, and verification reason codes.
// Zero external dependencies.

export const NETWORKS = {
  mainnet: {
    name: "Celo Mainnet",
    chainId: 42220,
    rpcUrl: "https://forno.celo.org",
    explorerUrl: "https://celoscan.io",
    contracts: {
      erc8004Identity: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
      selfAgentRegistry: "0xaC3DF9ABf80d0F5c020C06B04Cced27763355944",
      selfValidationRegistry: "0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577",
      selfReputationRegistry: "0x69Da18CF4Ac27121FD99cEB06e38c3DC78F363f4",
      celoAgentVisa: "0xCa97f7586CF9De62B8ca516d7Ee25f6AEae5e109",
      usdm: "0x765DE816845861e75A25fCA122bb6898B8B1282a",
      usdc: "0xcebA9300f2b948710d2653dD7B07f33A8B32118C",
      usdt: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e",
      ceur: "0xD8763CBa276a3738E6DE85b4b3bF5FDed6D6cA73",
      creal: "0xe8537a3d056DA446677B9E9d6c6dB704EaAb9787",
      wcelo: "0x471EcE3750Da237f93B8E339c536989b8978a438",
    },
    x402Facilitator: "https://api.x402.celo.org",
    // Live deployed CeloPreflightRegistry on Celo Mainnet (Chain ID 42220)
    preflightRegistry: process.env.CELO_PREFLIGHT_REGISTRY || "0xba5ea9218d11ba02ea2df7d1ed70e991843c252c",
  },
  sepolia: {
    name: "Celo Sepolia Testnet",
    chainId: 11142220,
    rpcUrl: "https://forno.celo-sepolia.celo-testnet.org",
    explorerUrl: "https://sepolia.celoscan.io",
    contracts: {
      erc8004Identity: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
      selfAgentRegistry: "0x043DaCac8b0771DD5b444bCC88f2f8BBDBEdd379",
      selfValidationRegistry: "0x84cA20B8A1559F136dA03913dbe6A7F68B6B240B",
      selfReputationRegistry: "0x3Bb0A898C1C0918763afC22ff624131b8F420CC2",
      celoAgentVisa: "0x0000000000000000000000000000000000000000",
      usdm: "0x874069Fa1Eb16D44d622F2e0Ca25eeA172369bC1",
      usdc: "0x01C5C0122039549AD1493B8220cABEdD739BC44E",
    },
    x402Facilitator: "https://api.x402.celo.org",
    preflightRegistry: process.env.CELO_SEPOLIA_PREFLIGHT_REGISTRY || "",
  },
};

export const DEPRECATED_CELO_PATTERNS = [
  { id: "alfajores-rpc", pattern: /alfajores-forno\.celo-testnet\.org/i, message: "Deprecated Alfajores RPC URL detected. Migrate to Celo Sepolia (forno.celo-sepolia.celo-testnet.org, Chain ID 11142220)." },
  { id: "alfajores-chain-id", pattern: /\b44787\b/, message: "Deprecated Alfajores Chain ID (44787) detected. Use Celo Sepolia (11142220) or Celo Mainnet (42220)." },
  { id: "baklava-rpc", pattern: /baklava-forno\.celo-testnet\.org/i, message: "Deprecated Baklava testnet RPC URL detected." },
  { id: "legacy-cusd-symbol-note", pattern: /\balfajores\.celoscan\.io\b/i, message: "Deprecated Alfajores explorer link detected. Use sepolia.celoscan.io or celoscan.io." },
];

export const CHECK_BITS = {
  ERC8004_REGISTERED: 1 << 0,
  URI_SCHEMA_VALID: 1 << 1,
  URI_PAYLOAD_DECODABLE: 1 << 2,
  ENDPOINTS_REACHABLE: 1 << 3,
  X402_COMPLIANT: 1 << 4,
  CELO_CONTRACTS_VERIFIED: 1 << 5,
  NO_SECRET_LEAKS: 1 << 6,
  SKILL_PROMPT_SAFE: 1 << 7,
  SELF_HUMAN_BACKED: 1 << 8,
  AGENT_VISA_HOLDER: 1 << 9,
};

export const CHECK_LABELS = {
  [CHECK_BITS.ERC8004_REGISTERED]: "ERC-8004 Registered",
  [CHECK_BITS.URI_SCHEMA_VALID]: "EIP-8004 Schema Valid",
  [CHECK_BITS.URI_PAYLOAD_DECODABLE]: "URI Payload Decodable",
  [CHECK_BITS.ENDPOINTS_REACHABLE]: "Endpoints Reachable",
  [CHECK_BITS.X402_COMPLIANT]: "x402 Payment Compliant",
  [CHECK_BITS.CELO_CONTRACTS_VERIFIED]: "Celo Contracts Verified",
  [CHECK_BITS.NO_SECRET_LEAKS]: "No Secret Leaks",
  [CHECK_BITS.SKILL_PROMPT_SAFE]: "SKILL.md / Prompt Safe",
  [CHECK_BITS.SELF_HUMAN_BACKED]: "Self Agent ID (SAID) Human-Backed",
  [CHECK_BITS.AGENT_VISA_HOLDER]: "Celo Agent Visa Holder",
};

export const REASON_CODES = {
  0: "OK",
  1: "NO_ATTESTATION",
  2: "REVOKED",
  3: "AGENT_NOT_REGISTERED",
  4: "OWNER_CHANGED",
  5: "URI_DRIFT",
  6: "EXPIRED",
  7: "SCORE_TOO_LOW",
  8: "MISSING_CHECKS",
  9: "MISSING_HUMAN_PROOF",
};

export function decodeChecksBitmap(bitmap) {
  const active = [];
  for (const [bitStr, label] of Object.entries(CHECK_LABELS)) {
    const bit = Number(bitStr);
    if ((bitmap & bit) === bit) active.push(label);
  }
  return active;
}
