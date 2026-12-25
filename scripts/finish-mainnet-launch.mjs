// Completes the mainnet launch after deploy.mjs & ERC-8004 register (Agent #10370):
// 1. Backfills setAgentURI(10370, ...) and writes deployments/mainnet-erc8004.json
// 2. Runs seed-real-attestations.mjs to audit & anchor real live Celo Mainnet ERC-8004 agents + SKILL.md
// 3. Verifies CeloPreflightRegistry source via Sourcify (no API key needed)
// 4. Generates READY_TO_SUBMIT.md with all live Celoscan links
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { NETWORKS } from "../src/constants.mjs";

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
const net = NETWORKS.mainnet;
const pk = process.env.CELO_PRIVATE_KEY;
const rpcUrl = process.env.CELO_RPC_URL || net.rpcUrl;
const chain = defineChain({
  id: net.chainId,
  name: net.name,
  nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
  rpcUrls: { default: { http: [rpcUrl] } },
});

const account = privateKeyToAccount(pk);
const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

const AGENT_ID = 10370;
const REGISTER_TX = "0xee4249c6d622bd976a1633d68ba3e9705f1fa19100b00f72d61ab6f99513ce09";

// 1. Backfill setAgentURI(10370, updatedUri)
const regJson = JSON.parse(fs.readFileSync(path.join(root, "docs", "agent-registration.json"), "utf8"));
regJson.registrations = [
  {
    agentId: AGENT_ID,
    agentRegistry: `eip155:${net.chainId}:${net.contracts.erc8004Identity}`,
  },
];
fs.writeFileSync(path.join(root, "docs", "agent-registration.json"), JSON.stringify(regJson, null, 2));
const updatedUri = "data:application/json;base64," + Buffer.from(JSON.stringify(regJson), "utf8").toString("base64");

const erc8004Abi = [
  {
    type: "function",
    name: "setAgentURI",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" },
      { name: "newURI", type: "string" },
    ],
    outputs: [],
  },
];

let updateTx = null;
try {
  updateTx = await walletClient.writeContract({
    address: net.contracts.erc8004Identity,
    abi: erc8004Abi,
    functionName: "setAgentURI",
    args: [BigInt(AGENT_ID), updatedUri],
  });
  await publicClient.waitForTransactionReceipt({ hash: updateTx });
  console.log(`Updated ERC-8004 Agent #${AGENT_ID} URI: ${net.explorerUrl}/tx/${updateTx}`);
} catch (err) {
  console.log(`Note: setAgentURI skipped (${err.shortMessage || err.message}). Initial URI is already live on-chain.`);
}

fs.writeFileSync(
  path.join(root, "deployments", "mainnet-erc8004.json"),
  JSON.stringify(
    {
      network: "mainnet",
      chainId: net.chainId,
      erc8004Registry: net.contracts.erc8004Identity,
      agentId: AGENT_ID,
      owner: account.address,
      registerTxHash: REGISTER_TX,
      updateUriTxHash: updateTx,
      registeredAt: new Date().toISOString(),
    },
    null,
    2
  )
);

// 2. Seed real live Celo Mainnet attestations
console.log("\n>>> Running seed-real-attestations.mjs --network mainnet");
execFileSync(process.execPath, [path.join(root, "scripts", "seed-real-attestations.mjs"), "--network", "mainnet"], {
  cwd: root,
  stdio: "inherit",
});

// 3. Submit source verification to Sourcify (permissionless, no API key needed)
const dep = JSON.parse(fs.readFileSync(path.join(root, "deployments", "mainnet.json"), "utf8"));
const artifact = JSON.parse(fs.readFileSync(path.join(root, "artifacts", "CeloPreflightRegistry.json"), "utf8"));
const solSource = fs.readFileSync(path.join(root, "contracts", "CeloPreflightRegistry.sol"), "utf8");

try {
  const compilerVersion = artifact.compiler.replace(/\.Emscripten\.clang$/, "");
  const sourcifyRes = await fetch("https://sourcify.dev/server/verify/solc-json", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      address: dep.address,
      chain: "42220",
      compilerVersion,
      contractName: "CeloPreflightRegistry",
      files: {
        "input.json": JSON.stringify(artifact.standardJsonInput),
      },
    }),
  });
  const sourcifyText = await sourcifyRes.text();
  console.log(`\nSourcify verification (${sourcifyRes.status}): ${sourcifyText.slice(0, 300)}`);
} catch (err) {
  console.log(`\nSourcify verification skipped: ${err.message}`);
}

// 4. Update .env with CELO_PREFLIGHT_REGISTRY & generate READY_TO_SUBMIT.md
const envPath = path.join(root, ".env");
if (fs.existsSync(envPath)) {
  const envTxt = fs.readFileSync(envPath, "utf8");
  fs.writeFileSync(
    envPath,
    envTxt.replace(/^CELO_PREFLIGHT_REGISTRY=.*$/m, `CELO_PREFLIGHT_REGISTRY=${dep.address}`),
    "utf8"
  );
}

const erc = JSON.parse(fs.readFileSync(path.join(root, "deployments", "mainnet-erc8004.json"), "utf8"));
const att = JSON.parse(fs.readFileSync(path.join(root, "deployments", "mainnet-attestations.json"), "utf8"));

const txLines = att.transactions
  .map((t) =>
    t.type === "attestAgent"
      ? `- Agent #${t.agentId} (${t.agentName || "unnamed"}, score ${t.score}/100): ${t.explorerUrl}`
      : `- Skill Package ${t.skillIdentifier} (score ${t.score}/100): ${t.explorerUrl}`
  )
  .join("\n");

let kit = fs.readFileSync(path.join(root, "PREZENTI_SUBMISSION_KIT.md"), "utf8");
kit = kit
  .replace("<FILL_FROM_deployments/mainnet-erc8004.json>", String(erc.agentId))
  .replace("<FILL_TX>", erc.registerTxHash)
  .replace("<FILL_FROM_deployments/mainnet.json>", `${dep.address} (${dep.explorerUrl})`)
  .replace("<FILL_DEPLOY_TX>", dep.deployTxHash)
  .replace("<FILL_ERC8004_TX>", erc.registerTxHash)
  .replace("<PASTE_5_TO_15_TX_URLS_FROM_deployments/mainnet-attestations.json>", txLines);

fs.writeFileSync(path.join(root, "READY_TO_SUBMIT.md"), kit, "utf8");

// Also update LAUNCH_ASSETS.md with the real Celoscan contract link
const launchPath = path.join(root, "LAUNCH_ASSETS.md");
const launchTxt = fs.readFileSync(launchPath, "utf8").replace("<PASTE_CELOSCAN_CONTRACT_URL>", dep.explorerUrl);
fs.writeFileSync(launchPath, launchTxt, "utf8");

const endBal = await publicClient.getBalance({ address: account.address });
console.log(`\nRemaining CELO balance: ${formatEther(endBal)} CELO`);
console.log(`Total attestations seeded: ${att.transactions.length}`);
console.log("Generated READY_TO_SUBMIT.md and updated LAUNCH_ASSETS.md!");
