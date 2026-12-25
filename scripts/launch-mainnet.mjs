// One-command mainnet launcher:
// 1. Verifies deployer CELO balance on Celo Mainnet (42220)
// 2. Deploys CeloPreflightRegistry.sol
// 3. Attempts Celoscan verification (or writes Standard JSON Input)
// 4. Registers Celo Preflight on Celo Mainnet ERC-8004 Identity Registry
// 5. Audits live Celo Mainnet ERC-8004 agents + SKILL.md and anchors real on-chain attestations
// 6. Generates READY_TO_SUBMIT.md with every live address & tx hash filled in!
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createPublicClient, defineChain, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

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
const pk = process.env.CELO_PRIVATE_KEY;
if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
  console.error("Missing CELO_PRIVATE_KEY in .env.");
  process.exit(1);
}

const rpcUrl = process.env.CELO_RPC_URL || "https://forno.celo.org";
const chain = defineChain({
  id: 42220,
  name: "Celo Mainnet",
  nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
  rpcUrls: { default: { http: [rpcUrl] } },
});
const account = privateKeyToAccount(pk);
const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
const bal = await publicClient.getBalance({ address: account.address });
console.log(`Deployer address: ${account.address}`);
console.log(`Celo Mainnet balance: ${formatEther(bal)} CELO`);

if (bal < 50_000_000_000_000_000n) {
  console.error("Insufficient CELO balance. Please fund the deployer address above with at least 0.5 to 2 CELO on Celo Mainnet (Chain ID 42220) and re-run: npm run launch:mainnet");
  process.exit(1);
}

function runNode(script, extraArgs = []) {
  console.log(`\n>>> Running ${script} ${extraArgs.join(" ")}`);
  execFileSync(process.execPath, [path.join(root, "scripts", script), ...extraArgs], {
    cwd: root,
    stdio: "inherit",
  });
}

runNode("deploy.mjs", ["--network", "mainnet"]);
runNode("verify-celoscan.mjs", ["--network", "mainnet"]);
runNode("register-erc8004.mjs", ["--network", "mainnet"]);
runNode("seed-real-attestations.mjs", ["--network", "mainnet"]);

// Generate READY_TO_SUBMIT.md with live hashes populated
const dep = JSON.parse(fs.readFileSync(path.join(root, "deployments", "mainnet.json"), "utf8"));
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
console.log("\nSUCCESS! Generated READY_TO_SUBMIT.md with all live Celo Mainnet addresses and transaction hashes.");
console.log("Next: commit & push deployments/ and docs/ so GitHub Pages updates immediately:");
console.log("  git add deployments docs/config.json docs/agent-registration.json && git commit -m \"chore: publish Celo Mainnet deployment and live attestations\" && git push");
