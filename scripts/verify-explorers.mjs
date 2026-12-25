// Submits permissionless source verification for CeloPreflightRegistry on Celo Blockscout and Sourcify v2.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dep = JSON.parse(fs.readFileSync(path.join(root, "deployments", "mainnet.json"), "utf8"));
const artifact = JSON.parse(fs.readFileSync(path.join(root, "artifacts", "CeloPreflightRegistry.json"), "utf8"));
const compilerVersion = artifact.compiler.replace(/\.Emscripten\.clang$/, "");

// 1. Sourcify v2 API (permissionless)
try {
  const res = await fetch(`https://sourcify.dev/server/v2/verify/42220/${dep.address}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      stdJsonInput: artifact.standardJsonInput,
      compilerVersion,
      contractIdentifier: "CeloPreflightRegistry.sol:CeloPreflightRegistry",
    }),
  });
  console.log("Sourcify v2:", res.status, (await res.text()).slice(0, 400));
} catch (e) {
  console.log("Sourcify v2 err:", e.message);
}

// 2. Celo Blockscout v2 standard-input verification (permissionless)
try {
  const form = new FormData();
  form.append("compiler_version", "v" + compilerVersion);
  form.append("contract_name", "CeloPreflightRegistry");
  form.append("license_type", "mit");
  form.append(
    "files[0]",
    new Blob([JSON.stringify(artifact.standardJsonInput)], { type: "application/json" }),
    "input.json"
  );
  const res = await fetch(
    `https://celo.blockscout.com/api/v2/smart-contracts/${dep.address}/verification/via/standard-input`,
    { method: "POST", body: form }
  );
  console.log("Celo Blockscout:", res.status, (await res.text()).slice(0, 400));
} catch (e) {
  console.log("Celo Blockscout err:", e.message);
}
