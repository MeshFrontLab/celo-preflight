// Compiles contracts/CeloPreflightRegistry.sol with solc-js and writes artifacts/CeloPreflightRegistry.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const name = "CeloPreflightRegistry";
const source = fs.readFileSync(path.join(root, "contracts", `${name}.sol`), "utf8");

const input = {
  language: "Solidity",
  sources: { [`${name}.sol`]: { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "paris",
    viaIR: true,
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object", "metadata"] } },
  },
};

const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors || []).filter((e) => e.severity === "error");
for (const e of out.errors || []) console.error(e.formattedMessage);
if (errors.length) process.exit(1);

const c = out.contracts[`${name}.sol`][name];
const artifact = {
  contractName: name,
  compiler: solc.version(),
  settings: input.settings,
  abi: c.abi,
  bytecode: "0x" + c.evm.bytecode.object,
  deployedBytecode: "0x" + c.evm.deployedBytecode.object,
  standardJsonInput: input,
};
fs.mkdirSync(path.join(root, "artifacts"), { recursive: true });
fs.writeFileSync(path.join(root, "artifacts", `${name}.json`), JSON.stringify(artifact, null, 2));
console.log(`Compiled ${name} with solc ${solc.version()} | runtime size: ${(c.evm.deployedBytecode.object.length / 2)} bytes`);
