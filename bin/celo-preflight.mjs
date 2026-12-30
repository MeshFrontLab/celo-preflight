#!/usr/bin/env node
// @meshfront/celo-preflight CLI (zero runtime dependencies)

import {
  auditAgentOnChain,
  auditRepository,
  verifyCounterpartyOnChain,
  verifySkillPackageOnChain,
  getChainStatus,
} from "../src/index.mjs";
import { formatVet402ProbeLines } from "../src/vet402.mjs";
import { startMcpServer } from "../src/mcp-server.mjs";

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      pos.push(a);
    }
  }
  return { cmd: pos[0] || "help", args: pos.slice(1), flags };
}

function printHelp() {
  console.log(`
celo-preflight v0.1.0 (MeshFrontLab)
Zero-dependency preflight verifier, MCP counterparty guard, and on-chain attestation CLI for Celo agents.

USAGE:
  celo-preflight audit [dir] [--network mainnet|sepolia] [--offline] [--json]
      Audit a local Celo agent repository (SKILL.md, AGENTS.md, .env, secrets, Celo addresses).

  celo-preflight agent <agentId> [--network mainnet|sepolia] [--skip-probes] [--json]
      Audit a live ERC-8004 registered agent on Celo Mainnet or Celo Sepolia.

  celo-preflight scan <startId> <endId> [--network mainnet|sepolia] [--skip-probes] [--json]
      Audit a range of live ERC-8004 agents and print a summary table.

  celo-preflight verify <agentId> --registry <0x...> [--min-score 60] [--require-human] [--network mainnet|sepolia] [--json]
      Query CeloPreflightRegistry.verifyCounterparty on-chain (with live ERC-8004 URI drift protection).

  celo-preflight verify-skill <identifier> --registry <0x...> [--hash 0x...] [--json]
      Verify an on-chain SKILL.md / MCP package supply-chain attestation.

  celo-preflight status [--network mainnet|sepolia]
      Check Celo RPC connectivity and chain head.

  celo-preflight mcp
      Start the Model Context Protocol (MCP) stdio JSON-RPC server for AI coding/runtime agents.
`);
}

function printRepoReport(report) {
  console.log(`\nCelo Preflight Repo Audit: ${report.directory}`);
  console.log(`Network: ${report.network} (Chain ID ${report.chainId}) | Files scanned: ${report.filesScanned}`);
  console.log(`Score: ${report.score}/100 | Status: ${report.passed ? "PASS" : "FAIL"} | Content Hash: ${report.contentHash}`);
  console.log(`Errors: ${report.summary.errors} | Warnings: ${report.summary.warnings} | Skill/Prompt files: ${report.skillFiles.length}`);
  if (report.addressesFound.length > 0) {
    console.log(`\nDiscovered EVM Addresses (${report.addressesFound.length}):`);
    for (const a of report.addressesFound) {
      const tag = a.canonicalName ? `canonical:${a.canonicalName}` : a.codeBytes === null ? "offline" : `${a.codeBytes}B code`;
      console.log(`  - ${a.address} [${tag}] (${a.files.join(", ")})`);
    }
  }
  if (report.findings.length > 0) {
    console.log(`\nFindings (${report.findings.length}):`);
    for (const f of report.findings) {
      console.log(`  [${f.severity.toUpperCase()}] (${f.code}) ${f.file}: ${f.message}`);
    }
  }
}

function printAgentReport(r) {
  console.log(`\nCelo ERC-8004 Agent #${r.agentId} (${r.network})`);
  if (!r.registered) {
    console.log(`  Status: NOT REGISTERED`);
    return;
  }
  console.log(`  Name:         ${r.agentName || "(unnamed / undecodable)"}`);
  console.log(`  Owner:        ${r.owner}`);
  console.log(`  URI Scheme:   ${r.uriScheme}`);
  console.log(`  Self ID:      ${r.humanBacked ? "YES (SAID verified)" : "NO"} | Agent Visa: ${r.hasAgentVisa ? "YES" : "NO"}`);
  console.log(`  Score:        ${r.score}/100 | Bitmap: 0x${r.checksBitmap.toString(16)} (${r.checks.join(", ") || "none"})`);
  console.log(`  ManifestHash: ${r.manifestHash}`);
  console.log(`  ReportHash:   ${r.reportHash}`);
  for (const line of formatVet402ProbeLines(r.endpointProbes)) console.log(line);
  if (r.findings.length > 0) {
    console.log(`  Findings:`);
    for (const f of r.findings) {
      console.log(`    [${f.severity.toUpperCase()}] (${f.code}) ${f.message}`);
    }
  }
}

async function main() {
  const { cmd, args, flags } = parseArgs(process.argv.slice(2));
  const network = flags.network || "mainnet";
  const asJson = Boolean(flags.json);

  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    printHelp();
    return;
  }

  if (cmd === "mcp") {
    startMcpServer();
    return;
  }

  if (cmd === "status") {
    const status = await getChainStatus(network, flags.rpc);
    console.log(asJson ? JSON.stringify(status, null, 2) : `${status.network} | Chain ID: ${status.chainId} | Block: ${status.blockNumber} | RPC: ${status.rpcUrl}`);
    return;
  }

  if (cmd === "audit") {
    const dir = args[0] || ".";
    const report = await auditRepository(dir, {
      network,
      rpcUrl: flags.rpc,
      offline: Boolean(flags.offline),
    });
    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printRepoReport(report);
    }
    if (!report.passed) process.exitCode = 1;
    return;
  }

  if (cmd === "agent") {
    const agentId = Number(args[0]);
    if (!Number.isInteger(agentId) || agentId < 0) {
      console.error("Usage: celo-preflight agent <agentId>");
      process.exit(1);
    }
    const report = await auditAgentOnChain(agentId, {
      network,
      rpcUrl: flags.rpc,
      offline: Boolean(flags.offline),
      skipProbes: Boolean(flags["skip-probes"]),
    });
    if (asJson) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printAgentReport(report);
    }
    return;
  }

  if (cmd === "scan") {
    const startId = Number(args[0] ?? 0);
    const endId = Number(args[1] ?? 10);
    const results = [];
    for (let id = startId; id <= endId; id++) {
      const r = await auditAgentOnChain(id, {
        network,
        rpcUrl: flags.rpc,
        offline: Boolean(flags.offline),
        skipProbes: Boolean(flags["skip-probes"]),
      });
      results.push(r);
    }
    if (asJson) {
      console.log(JSON.stringify(results, null, 2));
    } else {
      console.log(`\nERC-8004 Scan (${network}, Agent IDs ${startId}..${endId})`);
      console.log("ID   | Score | SelfID | Scheme          | Name / Issue");
      console.log("-----+-------+--------+-----------------+-------------------------------------------");
      for (const r of results) {
        const label = !r.registered
          ? "(unregistered)"
          : r.agentName || (r.findings[0] ? `[${r.findings[0].code}]` : "(unnamed)");
        console.log(
          `${String(r.agentId).padEnd(4)} | ${String(r.score).padStart(3)}   | ${(r.humanBacked ? "YES" : "NO").padEnd(6)} | ${String(r.uriScheme || "-").padEnd(15)} | ${label.slice(0, 48)}`
        );
      }
    }
    return;
  }

  if (cmd === "verify") {
    const agentId = Number(args[0]);
    if (!Number.isInteger(agentId) || agentId < 0) {
      console.error("Usage: celo-preflight verify <agentId> --registry <0x...>");
      process.exit(1);
    }
    const result = await verifyCounterpartyOnChain(agentId, {
      network,
      rpcUrl: flags.rpc,
      registry: flags.registry,
      auditor: flags.auditor,
      minScore: flags["min-score"] ? Number(flags["min-score"]) : 60,
      requiredChecksMask: flags["required-mask"] ? Number(flags["required-mask"]) : 0,
      maxAgeSeconds: flags["max-age"] ? Number(flags["max-age"]) : 0,
      requireHumanProof: Boolean(flags["require-human"]),
    });
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`\nCounterparty Verification: Agent #${result.agentId} on ${result.network}`);
      console.log(`  Safe:       ${result.safe ? "YES" : "NO"} (${result.reason})`);
      console.log(`  Score:      ${result.attestation.score}/100`);
      console.log(`  Auditor:    ${result.attestation.auditor}`);
      console.log(`  Checks:     ${result.attestation.checks.join(", ") || "none"}`);
    }
    if (!result.safe) process.exitCode = 1;
    return;
  }

  if (cmd === "verify-skill") {
    const skillId = args[0];
    if (!skillId) {
      console.error("Usage: celo-preflight verify-skill <identifier> --registry <0x...>");
      process.exit(1);
    }
    const result = await verifySkillPackageOnChain(skillId, {
      network,
      rpcUrl: flags.rpc,
      registry: flags.registry,
      expectedContentHash: flags.hash,
      minScore: flags["min-score"] ? Number(flags["min-score"]) : 60,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.valid) process.exitCode = 1;
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
