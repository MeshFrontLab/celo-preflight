// Audits real live ERC-8004 agents on Celo Mainnet (plus local MeshFrontLab & Celopedia SKILL packages)
// and publishes verifiable on-chain attestations into the deployed CeloPreflightRegistry contract.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { NETWORKS } from "../src/constants.mjs";
import { auditAgentOnChain, auditRepository } from "../src/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadDotEnv() {
  const envFile = path.join(root, ".env");
  if (!fs.existsSync(envFile)) return;
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) {
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

loadDotEnv();

const netIdx = process.argv.indexOf("--network");
const networkName = netIdx !== -1 && process.argv[netIdx + 1] ? process.argv[netIdx + 1] : "mainnet";
const net = NETWORKS[networkName];
const pk = process.env.CELO_PRIVATE_KEY;
if (!pk) throw new Error("Set CELO_PRIVATE_KEY in .env first.");

const deployment = JSON.parse(fs.readFileSync(path.join(root, "deployments", `${networkName}.json`), "utf8"));
const artifact = JSON.parse(fs.readFileSync(path.join(root, "artifacts", "CeloPreflightRegistry.json"), "utf8"));
const rpcUrl = (networkName === "sepolia" ? process.env.CELO_SEPOLIA_RPC_URL : process.env.CELO_RPC_URL) || net.rpcUrl;

const chain = defineChain({
  id: net.chainId,
  name: net.name,
  nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
  rpcUrls: { default: { http: [rpcUrl] } },
});

const account = privateKeyToAccount(pk);
const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

// Target real live Celo Mainnet ERC-8004 agents (IDs 0..11 + our own registered agent if present)
const targetIds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20];
const erc8004SelfFile = path.join(root, "deployments", `${networkName}-erc8004.json`);
if (fs.existsSync(erc8004SelfFile)) {
  const selfReg = JSON.parse(fs.readFileSync(erc8004SelfFile, "utf8"));
  if (typeof selfReg.agentId === "number" && !targetIds.includes(selfReg.agentId)) {
    targetIds.push(selfReg.agentId);
  }
}

const txLog = [];
console.log(`Auditing and attesting ${targetIds.length} real ERC-8004 agents on ${net.name}...`);

for (const id of targetIds) {
  const report = await auditAgentOnChain(id, { network: networkName, rpcUrl });
  if (!report.registered) {
    console.log(`  Agent #${id}: not registered, skipping.`);
    continue;
  }

  console.log(`  Agent #${id} (${report.agentName || "unnamed"}): score=${report.score}, bitmap=0x${report.checksBitmap.toString(16)}, findings=${report.findings.length}`);
  const hash = await walletClient.writeContract({
    address: deployment.address,
    abi: artifact.abi,
    functionName: "attestAgent",
    args: [BigInt(id), report.manifestHash, report.reportHash, report.checksBitmap, report.score],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  txLog.push({
    type: "attestAgent",
    agentId: id,
    agentName: report.agentName,
    score: report.score,
    checksBitmap: report.checksBitmap,
    humanBacked: report.humanBacked,
    findingsCount: report.findings.length,
    txHash: hash,
    blockNumber: Number(receipt.blockNumber),
    explorerUrl: `${net.explorerUrl}/tx/${hash}`,
  });
  console.log(`    -> Attested on-chain: ${net.explorerUrl}/tx/${hash}`);
}

// Also attest our own SKILL.md / repo package on-chain
const repoReport = await auditRepository(root, { network: networkName, rpcUrl });
const skillHash = await walletClient.writeContract({
  address: deployment.address,
  abi: artifact.abi,
  functionName: "attestSkillPackage",
  args: [
    "github:MeshFrontLab/celo-preflight",
    "0.1.0",
    repoReport.contentHash,
    repoReport.contentHash,
    repoReport.checksBitmap,
    repoReport.score,
  ],
});
const skillReceipt = await publicClient.waitForTransactionReceipt({ hash: skillHash });
txLog.push({
  type: "attestSkillPackage",
  skillIdentifier: "github:MeshFrontLab/celo-preflight",
  score: repoReport.score,
  txHash: skillHash,
  blockNumber: Number(skillReceipt.blockNumber),
  explorerUrl: `${net.explorerUrl}/tx/${skillHash}`,
});
console.log(`Attested skill package github:MeshFrontLab/celo-preflight -> ${net.explorerUrl}/tx/${skillHash}`);

const outPath = path.join(root, "deployments", `${networkName}-attestations.json`);
fs.writeFileSync(outPath, JSON.stringify({ network: networkName, registry: deployment.address, transactions: txLog }, null, 2));

if (networkName === "mainnet") {
  const docsConfigPath = path.join(root, "docs", "config.json");
  const existing = fs.existsSync(docsConfigPath) ? JSON.parse(fs.readFileSync(docsConfigPath, "utf8")) : {};
  existing.sampleAgentIds = txLog.filter((t) => t.type === "attestAgent").map((t) => t.agentId);
  existing.recentTransactions = txLog;
  fs.writeFileSync(docsConfigPath, JSON.stringify(existing, null, 2));
}

console.log(`\nCompleted ${txLog.length} real on-chain attestation transactions. Saved to ${outPath}`);
