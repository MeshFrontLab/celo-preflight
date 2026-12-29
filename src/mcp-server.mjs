// Zero-dependency Model Context Protocol (MCP) stdio server for Celo agent preflight verification.
// Compatible with Claude Code, Cursor, Codex, OpenClaw, and any MCP 2024-11-05 JSON-RPC 2.0 client.

import readline from "node:readline";
import {
  auditAgentOnChain,
  auditRepository,
  evaluatePqReadiness,
  verifyCounterpartyOnChain,
  verifySkillPackageOnChain,
} from "./index.mjs";

const SERVER_INFO = {
  name: "celo-preflight-mcp",
  version: "0.1.0",
};

const TOOLS = [
  {
    name: "verify_celo_counterparty",
    description:
      "Verifies an ERC-8004 agent against CeloPreflightRegistry on Celo Mainnet before executing an x402 payment or MCP call. Automatically catches post-audit URI drift, ownership transfer, expiry, and Self Agent ID status.",
    inputSchema: {
      type: "object",
      properties: {
        agentId: { type: "integer", description: "ERC-8004 numeric agentId on Celo" },
        network: { type: "string", enum: ["mainnet", "sepolia"], default: "mainnet" },
        registry: { type: "string", description: "Optional CeloPreflightRegistry address override" },
        minScore: { type: "integer", minimum: 0, maximum: 100, default: 60 },
        requiredChecksMask: { type: "integer", default: 0 },
        maxAgeSeconds: { type: "integer", default: 0 },
        requireHumanProof: { type: "boolean", default: false },
      },
      required: ["agentId"],
    },
  },
  {
    name: "audit_celo_agent",
    description:
      "Runs a live preflight audit of any ERC-8004 agent on Celo: reads ownerOf/tokenURI, checks Self Agent ID (SAID) and Celo Agent Visa, decodes HTTPS/IPFS/base64/gzip agentURI manifests, validates EIP-8004 schema, and probes declared service endpoints.",
    inputSchema: {
      type: "object",
      properties: {
        agentId: { type: "integer", description: "ERC-8004 numeric agentId on Celo" },
        network: { type: "string", enum: ["mainnet", "sepolia"], default: "mainnet" },
        skipProbes: { type: "boolean", default: false },
      },
      required: ["agentId"],
    },
  },
  {
    name: "audit_celo_repo",
    description:
      "Audits a local Celo agent repository for SKILL.md / AGENTS.md prompt safety, leaked keys, .env hygiene, deprecated Alfajores configs, and Celo Mainnet contract bytecode verification.",
    inputSchema: {
      type: "object",
      properties: {
        directory: { type: "string", description: "Path to the local repository directory to audit" },
        network: { type: "string", enum: ["mainnet", "sepolia"], default: "mainnet" },
        offline: { type: "boolean", default: false },
      },
      required: ["directory"],
    },
  },
  {
    name: "verify_celo_skill_package",
    description:
      "Verifies an on-chain supply-chain attestation for a SKILL.md or MCP package identifier in CeloPreflightRegistry.",
    inputSchema: {
      type: "object",
      properties: {
        skillIdentifier: { type: "string", description: "Canonical package or repo identifier, e.g. github:MeshFrontLab/celo-preflight" },
        expectedContentHash: { type: "string", description: "Optional 0x-prefixed bytes32 Keccak-256 content hash" },
        minScore: { type: "integer", default: 60 },
        network: { type: "string", enum: ["mainnet", "sepolia"], default: "mainnet" },
        registry: { type: "string", description: "Optional CeloPreflightRegistry address override" },
      },
      required: ["skillIdentifier"],
    },
  },
  {
    name: "audit_celo_pq_readiness",
    description:
      "Evaluates post-quantum readiness for a Celo account, smart contract, or agent rail and returns a deterministic PASS/WARN/FAIL score, findings, and ERC-4337/EIP-7932/ML-DSA migration guidance.",
    inputSchema: {
      type: "object",
      properties: {
        address: { type: "string", description: "Optional Celo account or contract address" },
        chain: { type: "string", default: "celo-mainnet" },
        outboundTxCount: { type: "integer", minimum: 0, default: 0 },
        isSmartAccount: { type: "boolean", default: false },
        staticUpgradeAdmin: { type: "boolean", default: false },
        hardcodedEcrecoverOrBn254: { type: "boolean", default: false },
        hasHybridReceipts: { type: "boolean", default: false },
        hasCbom: { type: "boolean", default: false },
        tlsHybridKex: { type: "boolean", default: false },
      },
    },
  },
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

async function handleToolCall(name, args = {}) {
  switch (name) {
    case "verify_celo_counterparty":
      return await verifyCounterpartyOnChain(args.agentId, args);
    case "audit_celo_agent":
      return await auditAgentOnChain(args.agentId, args);
    case "audit_celo_repo":
      return await auditRepository(args.directory, args);
    case "verify_celo_skill_package":
      return await verifySkillPackageOnChain(args.skillIdentifier, args);
    case "audit_celo_pq_readiness":
      return evaluatePqReadiness({ chain: "celo-mainnet", ...args });
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export async function handleJsonRpcMessage(req) {
  if (!req || req.jsonrpc !== "2.0") return null;
  const { id, method, params } = req;

  if (method === "notifications/initialized" || id === undefined) {
    return null;
  }

  try {
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    }

    if (method === "tools/call") {
      const output = await handleToolCall(params?.name, params?.arguments || {});
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
          isError: false,
        },
      };
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  } catch (err) {
    if (method === "tools/call") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify({ error: err.message }, null, 2) }],
          isError: true,
        },
      };
    }
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32000, message: err.message },
    };
  }
}

export function startMcpServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const parsed = JSON.parse(trimmed);
      const reply = await handleJsonRpcMessage(parsed);
      if (reply) send(reply);
    } catch (err) {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: `Parse error: ${err.message}` } });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`) {
  startMcpServer();
}
