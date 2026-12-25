import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { keccak256 as viemKeccak256, toBytes } from "viem";
import { keccak256, functionSelector } from "../src/abi.mjs";
import { decodeDataUri, resolveAgentUri, validateErc8004Manifest } from "../src/manifest.mjs";
import { auditRepository } from "../src/repo-audit.mjs";
import { handleJsonRpcMessage } from "../src/mcp-server.mjs";

test("Zero-dependency keccak256 matches viem keccak256 identically", () => {
  const vectors = [
    "",
    "hello",
    "ownerOf(uint256)",
    "verifyCounterparty(uint256,uint8,uint32,uint64,bool)",
    "github:MeshFrontLab/celo-preflight",
    "a".repeat(500),
    "Celo Mainnet 42220 ERC-8004 Self Agent ID",
  ];
  for (const v of vectors) {
    assert.equal(keccak256(v), viemKeccak256(toBytes(v)), `Mismatch on vector: ${v.slice(0, 32)}`);
  }
  assert.equal(functionSelector("ownerOf(uint256)"), "0x6352211e");
  assert.equal(functionSelector("tokenURI(uint256)"), "0xc87b56dd");
  assert.equal(functionSelector("balanceOf(address)"), "0x70a08231");
});

test("decodeDataUri supports plain base64 and Celo Agent #1 enc=gzip;base64 payloads", () => {
  const sample = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: "Test Celo Agent",
    description: "Autonomous verification agent on Celo Mainnet",
    services: [{ name: "MCP", endpoint: "https://mcp.example.org/rpc" }],
  };
  const b64 = Buffer.from(JSON.stringify(sample), "utf8").toString("base64");
  const d1 = decodeDataUri(`data:application/json;base64,${b64}`);
  assert.equal(d1.json.name, "Test Celo Agent");
  assert.equal(d1.encoding, "data:base64");

  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(sample), "utf8")).toString("base64");
  const d2 = decodeDataUri(`data:application/json;enc=gzip;level=6;base64,${gz}`);
  assert.equal(d2.json.name, "Test Celo Agent");
  assert.equal(d2.encoding, "data:gzip+base64");
});

test("resolveAgentUri and validateErc8004Manifest catch real Celo Mainnet defects", async () => {
  // Real Celo Agent #3 bug: placeholder URL
  const res3 = await resolveAgentUri("https://raw.githubusercontent.com/YOUR_USER/YOUR_REPO/main/agent-registration.json", { offline: true });
  assert.equal(res3.ok, false);
  assert.ok(res3.findings.some((f) => f.code === "PLACEHOLDER_URI"));

  // Real Celo Agent #5 bug: comma-joined hostnames
  const res5 = await resolveAgentUri("https://selfmolt.replit.app,selfclaw.app,selfclaw.ai/api/v1/registration.json", { offline: true });
  assert.equal(res5.ok, false);
  assert.ok(res5.findings.some((f) => f.code === "COMMA_JOINED_HOST"));

  // Real Celo Agent #0 nuance: agentId: null inside registrations[]
  const val0 = validateErc8004Manifest(
    {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: "AgentZero",
      description: "A valid agent with null registration agentId",
      registrations: [{ agentId: null, agentRegistry: "eip155:42220:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432" }],
    },
    0,
    42220
  );
  assert.equal(val0.valid, true);
  assert.ok(val0.findings.some((f) => f.code === "NULL_REGISTRATION_AGENT_ID"));
});

test("auditRepository catches leaked private keys, broken SKILL.md braces, and deprecated Alfajores configs", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "celo-preflight-test-"));
  try {
    fs.writeFileSync(
      path.join(tmp, "SKILL.md"),
      "# Broken Skill\nUse {{unclosed_var and RPC https://alfajores-forno.celo-testnet.org (Chain 44787).\n"
    );
    fs.writeFileSync(
      path.join(tmp, "config.js"),
      `const PRIVATE_KEY = "0x${"a".repeat(64)}";\nconst REG = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";\n`
    );
    fs.writeFileSync(path.join(tmp, ".env"), "CELO_RPC_URL=https://forno.celo.org\n");
    fs.writeFileSync(path.join(tmp, ".env.example"), "CELO_RPC_URL=\nCELO_PRIVATE_KEY=\n");

    const report = await auditRepository(tmp, { offline: true });
    assert.equal(report.passed, false);
    assert.ok(report.findings.some((f) => f.code === "BROKEN_TEMPLATE_VARS"));
    assert.ok(report.findings.some((f) => f.code === "private-key-hex"));
    assert.ok(report.findings.some((f) => f.code === "alfajores-rpc"));
    assert.ok(report.findings.some((f) => f.code === "ENV_NOT_GITIGNORED"));
    assert.ok(report.findings.some((f) => f.code === "MISSING_ENV_KEY"));
    assert.ok(report.addressesFound.some((a) => a.canonicalName === "erc8004Identity"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("MCP JSON-RPC server handles initialize, tools/list, and tools/call", async () => {
  const initRes = await handleJsonRpcMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
  assert.equal(initRes.result.serverInfo.name, "celo-preflight-mcp");

  const listRes = await handleJsonRpcMessage({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  assert.equal(listRes.result.tools.length, 4);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "celo-preflight-mcp-"));
  try {
    fs.writeFileSync(path.join(tmp, "SKILL.md"), "# Clean Celo Skill\nUses Celo Mainnet 42220.\n");
    const callRes = await handleJsonRpcMessage({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "audit_celo_repo", arguments: { directory: tmp, offline: true } },
    });
    assert.equal(callRes.result.isError, false);
    const parsed = JSON.parse(callRes.result.content[0].text);
    assert.equal(parsed.passed, true);
    assert.equal(parsed.score, 100);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
