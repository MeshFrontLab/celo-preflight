// Registers Celo Preflight as a live autonomous verification agent on Celo Mainnet's canonical
// ERC-8004 Identity Registry (0x8004A169FB4a3325136EB29fA0ceB6D2e539a432). No NFC passport required.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http, decodeEventLog } from "viem";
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

const netIdx = process.argv.indexOf("--network");
const networkName = netIdx !== -1 && process.argv[netIdx + 1] ? process.argv[netIdx + 1] : "mainnet";
const net = NETWORKS[networkName];
const pk = process.env.CELO_PRIVATE_KEY;
if (!pk) throw new Error("Set CELO_PRIVATE_KEY in .env first.");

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

const regJson = JSON.parse(fs.readFileSync(path.join(root, "docs", "agent-registration.json"), "utf8"));
const dataUri = "data:application/json;base64," + Buffer.from(JSON.stringify(regJson), "utf8").toString("base64");

const erc8004Abi = [
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentURI", type: "string" }],
    outputs: [{ name: "agentId", type: "uint256" }],
  },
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
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "tokenId", type: "uint256", indexed: true },
    ],
  },
];

const txHash = await walletClient.writeContract({
  address: net.contracts.erc8004Identity,
  abi: erc8004Abi,
  functionName: "register",
  args: [dataUri],
});

console.log(`ERC-8004 registration tx submitted: ${net.explorerUrl}/tx/${txHash}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

let mintedAgentId = null;
for (const log of receipt.logs) {
  try {
    const decoded = decodeEventLog({ abi: erc8004Abi, data: log.data, topics: log.topics });
    if (decoded.eventName === "Transfer") {
      mintedAgentId = Number(decoded.args.tokenId);
      break;
    }
  } catch {
    // ignore non-Transfer logs
  }
}

console.log(`Registered ERC-8004 Agent ID: ${mintedAgentId}`);

// Backfill exact minted agentId into registration metadata and update on-chain URI so registrations[] matches!
if (mintedAgentId !== null) {
  regJson.registrations = [
    {
      agentId: mintedAgentId,
      agentRegistry: `eip155:${net.chainId}:${net.contracts.erc8004Identity}`,
    },
  ];
  fs.writeFileSync(path.join(root, "docs", "agent-registration.json"), JSON.stringify(regJson, null, 2));
  const updatedUri = "data:application/json;base64," + Buffer.from(JSON.stringify(regJson), "utf8").toString("base64");
  const updateTx = await walletClient.writeContract({
    address: net.contracts.erc8004Identity,
    abi: erc8004Abi,
    functionName: "setAgentURI",
    args: [BigInt(mintedAgentId), updatedUri],
  });
  await publicClient.waitForTransactionReceipt({ hash: updateTx });
  console.log(`Updated ERC-8004 agentURI with backfilled agentId=${mintedAgentId}: ${net.explorerUrl}/tx/${updateTx}`);

  const recordPath = path.join(root, "deployments", `${networkName}-erc8004.json`);
  fs.writeFileSync(
    recordPath,
    JSON.stringify(
      {
        network: networkName,
        chainId: net.chainId,
        erc8004Registry: net.contracts.erc8004Identity,
        agentId: mintedAgentId,
        owner: account.address,
        registerTxHash: txHash,
        updateUriTxHash: updateTx,
        registeredAt: new Date().toISOString(),
      },
      null,
      2
    )
  );
}
