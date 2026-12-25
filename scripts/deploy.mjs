// Deploys CeloPreflightRegistry.sol to Celo Mainnet (42220) or Celo Sepolia (11142220)
// and updates deployments/<network>.json + docs/config.json automatically.
import fs from "node:fs";
import path from "node:path";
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

const netFlagIdx = process.argv.indexOf("--network");
const networkName = netFlagIdx !== -1 && process.argv[netFlagIdx + 1] ? process.argv[netFlagIdx + 1] : "mainnet";
const net = NETWORKS[networkName];
if (!net) throw new Error(`Unknown network: ${networkName}`);

const pk = process.env.CELO_PRIVATE_KEY;
if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
  console.error("Missing or invalid CELO_PRIVATE_KEY in .env (expected 0x-prefixed 64-hex string).");
  process.exit(1);
}

const rpcUrl = (networkName === "sepolia" ? process.env.CELO_SEPOLIA_RPC_URL : process.env.CELO_RPC_URL) || net.rpcUrl;
const artifact = JSON.parse(fs.readFileSync(path.join(root, "artifacts", "CeloPreflightRegistry.json"), "utf8"));

const chain = defineChain({
  id: net.chainId,
  name: net.name,
  nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 },
  rpcUrls: { default: { http: [rpcUrl] } },
  blockExplorers: { default: { name: "Celoscan", url: net.explorerUrl } },
});

const account = privateKeyToAccount(pk);
const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

const bal = await publicClient.getBalance({ address: account.address });
console.log(`Deploying CeloPreflightRegistry to ${net.name} (Chain ID ${net.chainId})`);
console.log(`Deployer: ${account.address} | Balance: ${formatEther(bal)} CELO`);
if (bal === 0n) {
  console.error("Deployer wallet has 0 CELO. Fund with at least 0.5 CELO for deployment and attestation gas.");
  process.exit(1);
}

const constructorArgs = [
  net.contracts.erc8004Identity,
  net.contracts.selfAgentRegistry,
  net.contracts.celoAgentVisa,
];

const hash = await walletClient.deployContract({
  abi: artifact.abi,
  bytecode: artifact.bytecode,
  args: constructorArgs,
});

console.log(`Deployment tx submitted: ${net.explorerUrl}/tx/${hash}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
const deployedAddress = receipt.contractAddress;

console.log(`CeloPreflightRegistry deployed at: ${deployedAddress}`);
console.log(`Explorer: ${net.explorerUrl}/address/${deployedAddress}`);

fs.mkdirSync(path.join(root, "deployments"), { recursive: true });
const deploymentRecord = {
  network: networkName,
  chainId: net.chainId,
  contractName: "CeloPreflightRegistry",
  address: deployedAddress,
  deployer: account.address,
  deployTxHash: hash,
  blockNumber: Number(receipt.blockNumber),
  gasUsed: receipt.gasUsed.toString(),
  constructorArgs,
  compiler: artifact.compiler,
  deployedAt: new Date().toISOString(),
  explorerUrl: `${net.explorerUrl}/address/${deployedAddress}`,
};

fs.writeFileSync(path.join(root, "deployments", `${networkName}.json`), JSON.stringify(deploymentRecord, null, 2));

if (networkName === "mainnet") {
  const docsConfigPath = path.join(root, "docs", "config.json");
  const existing = fs.existsSync(docsConfigPath) ? JSON.parse(fs.readFileSync(docsConfigPath, "utf8")) : {};
  fs.writeFileSync(
    docsConfigPath,
    JSON.stringify(
      {
        ...existing,
        chainId: 42220,
        rpcUrl: "https://forno.celo.org",
        explorerUrl: "https://celoscan.io",
        preflightRegistry: deployedAddress,
        deployTxHash: hash,
        erc8004Registry: net.contracts.erc8004Identity,
        selfAgentRegistry: net.contracts.selfAgentRegistry,
        agentVisaRegistry: net.contracts.celoAgentVisa,
      },
      null,
      2
    )
  );
  console.log("Updated docs/config.json with mainnet registry address.");
}
