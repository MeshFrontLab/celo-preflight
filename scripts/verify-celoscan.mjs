// Verifies CeloPreflightRegistry.sol source code on Celoscan via Etherscan V2 API (chainid=42220 or 11142220).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeAbiParameters } from "viem";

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
const deployment = JSON.parse(fs.readFileSync(path.join(root, "deployments", `${networkName}.json`), "utf8"));
const artifact = JSON.parse(fs.readFileSync(path.join(root, "artifacts", "CeloPreflightRegistry.json"), "utf8"));

const apiKey = process.env.CELOSCAN_API_KEY;
if (!apiKey) {
  console.log("No CELOSCAN_API_KEY found in .env.");
  console.log("You can verify manually on Celoscan using Standard JSON Input:");
  const outPath = path.join(root, "deployments", `${networkName}-standard-json-input.json`);
  fs.writeFileSync(outPath, JSON.stringify(artifact.standardJsonInput, null, 2));
  console.log(`Saved Standard JSON Input to: ${outPath}`);
  console.log(`Compiler version: v${artifact.compiler.replace(/\.Emscripten\.clang$/, "")}`);
  process.exit(0);
}

const encodedArgs = encodeAbiParameters(
  [{ type: "address" }, { type: "address" }, { type: "address" }],
  deployment.constructorArgs
).slice(2);

const compilerVersion = "v" + artifact.compiler.replace(/\.Emscripten\.clang$/, "");
const body = new URLSearchParams({
  module: "contract",
  action: "verifysourcecode",
  codeformat: "solidity-standard-json-input",
  sourceCode: JSON.stringify(artifact.standardJsonInput),
  contractaddress: deployment.address,
  contractname: "CeloPreflightRegistry.sol:CeloPreflightRegistry",
  compilerversion: compilerVersion,
  constructorArguements: encodedArgs,
  licenseType: "3",
});

const url = `https://api.etherscan.io/v2/api?chainid=${deployment.chainId}&apikey=${apiKey}`;
const res = await fetch(url, { method: "POST", body });
const json = await res.json();
console.log("Celoscan verification submission:", JSON.stringify(json, null, 2));
