// Safely initializes a dedicated gitignored .env with a fresh deployer key if .env does not exist.
// NEVER prints the private key to stdout; outputs only the public 0x address to fund with CELO.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");

if (fs.existsSync(envPath)) {
  const txt = fs.readFileSync(envPath, "utf8");
  const m = txt.match(/^CELO_PRIVATE_KEY=(0x[0-9a-fA-F]{64})/m);
  if (m) {
    const acc = privateKeyToAccount(m[1]);
    console.log(JSON.stringify({ created: false, address: acc.address, envPath }));
    process.exit(0);
  }
}

const pk = generatePrivateKey();
const acc = privateKeyToAccount(pk);
const content = [
  "# Celo Mainnet & Sepolia configuration (gitignored - NEVER commit)",
  "CELO_RPC_URL=https://forno.celo.org",
  "CELO_SEPOLIA_RPC_URL=https://forno.celo-sepolia.celo-testnet.org",
  "",
  `# Dedicated Celo Preflight deployer & auditor wallet (Public address: ${acc.address})`,
  `CELO_PRIVATE_KEY=${pk}`,
  "",
  "# Populated automatically by npm run deploy:mainnet",
  "CELO_PREFLIGHT_REGISTRY=",
  "",
  "# Optional Etherscan V2 / Celoscan API key for automatic source verification",
  "CELOSCAN_API_KEY=",
  "",
].join("\n");

fs.writeFileSync(envPath, content, { encoding: "utf8", mode: 0o600 });
console.log(JSON.stringify({ created: true, address: acc.address, envPath }));
