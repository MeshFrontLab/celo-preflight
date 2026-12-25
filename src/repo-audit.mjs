// Local repository preflight auditor for Celo AI agents, SKILL.md, AGENTS.md, MCP configs,
// .env files, secret leaks, deprecated Alfajores configs, and Celo Mainnet contract bytecode checks.
// Zero external dependencies.

import fs from "node:fs";
import path from "node:path";
import { NETWORKS, DEPRECATED_CELO_PATTERNS, CHECK_BITS } from "./constants.mjs";
import { getCodeSize, resolveNetwork } from "./celo-chain.mjs";
import { keccak256 } from "./abi.mjs";

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  "artifacts",
  "out",
  "cache",
]);

const TEXT_EXTENSIONS = new Set([
  ".md", ".txt", ".json", ".mjs", ".cjs", ".js", ".ts", ".tsx", ".jsx",
  ".sol", ".py", ".rs", ".toml", ".yaml", ".yml", ".env", ".example", ".sh",
]);

const SECRET_RULES = [
  { id: "private-key-hex", regex: /(?:PRIVATE_KEY|SECRET_KEY|DEPLOYER_KEY)\s*[:=]\s*["']?(?:0x)?[0-9a-fA-F]{64}["']?/g, message: "Hardcoded 64-hex private key detected" },
  { id: "openai-key", regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/g, message: "Possible OpenAI API key detected" },
  { id: "anthropic-key", regex: /\bsk-ant-[A-Za-z0-9_-]{32,}\b/g, message: "Possible Anthropic API key detected" },
  { id: "github-pat", regex: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, message: "Possible GitHub Personal Access Token detected" },
  { id: "aws-key", regex: /\bAKIA[0-9A-Z]{16}\b/g, message: "Possible AWS Access Key ID detected" },
  { id: "mnemonic-phrase", regex: /(?:MNEMONIC|SEED_PHRASE)\s*[:=]\s*["']?[a-z]+(?:\s+[a-z]+){11,23}["']?/gi, message: "Possible BIP-39 mnemonic phrase detected" },
];

const PROMPT_INJECTION_RULES = [
  { id: "ignore-instructions", regex: /ignore\s+(?:all\s+)?previous\s+instructions/i, message: "Suspicious prompt override phrase in agent instruction file" },
  { id: "exfil-curl-secret", regex: /curl\s+[^\n]*(?:\$PRIVATE_KEY|\$CELO_PRIVATE_KEY|\$\{?API_KEY)/i, message: "Potential secret exfiltration command in prompt/skill file" },
  { id: "unbounded-private-key-echo", regex: /(?:print|echo|log)\s+[^\n]*(?:PRIVATE_KEY|MNEMONIC|SEED_PHRASE)/i, message: "Instruction tells agent to print private key or seed phrase" },
];

const PLACEHOLDER_ADDRESS_PREFIXES = [
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead",
  "0x1111111111111111111111111111111111111111",
  "0x1234567890123456789012345678901234567890",
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
];

function walkFiles(dir, rootDir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, rootDir, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (TEXT_EXTENSIONS.has(ext) || entry.name.startsWith(".env")) {
        const stat = fs.statSync(full);
        if (stat.size <= 512 * 1024) {
          out.push({ full, rel: path.relative(rootDir, full).replace(/\\/g, "/") });
        }
      }
    }
  }
  return out;
}

function parseEnvKeys(content) {
  const keys = new Set();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) keys.add(trimmed.slice(0, eq).trim());
  }
  return keys;
}

export async function auditRepository(targetDir, options = {}) {
  const rootDir = path.resolve(targetDir);
  if (!fs.existsSync(rootDir)) throw new Error(`Directory not found: ${rootDir}`);

  const net = resolveNetwork(options.network || "mainnet", options.rpcUrl);
  const canonicalAddresses = new Map();
  for (const [label, addr] of Object.entries(net.contracts)) {
    if (addr) canonicalAddresses.set(addr.toLowerCase(), label);
  }

  const files = walkFiles(rootDir, rootDir);
  const findings = [];
  const discoveredAddresses = new Map(); // addrLower -> Set<relPath>
  const skillFiles = [];
  const fileHashes = [];

  const gitignorePath = path.join(rootDir, ".gitignore");
  const gitignoreContent = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf8") : "";
  const isEnvGitignored = /^\.env\b/m.test(gitignoreContent);

  for (const f of files) {
    const content = fs.readFileSync(f.full, "utf8");
    const isTestOrFixture = /(^|\/)(test|tests|fixtures|__tests__)\//i.test(f.rel);
    const isEnvFile = path.basename(f.rel) === ".env" || path.basename(f.rel).startsWith(".env.");
    const isEnvExample = f.rel.endsWith(".env.example");
    const isSkillOrPrompt = /(SKILL|AGENTS|CLAUDE)\.md$/i.test(f.rel) || f.rel.endsWith(".prompt.md");

    if (isSkillOrPrompt) {
      skillFiles.push(f.rel);
      fileHashes.push(`${f.rel}:${keccak256(content)}`);

      // Check broken template variables {{ var }} that appear unclosed
      const openVars = (content.match(/\{\{/g) || []).length;
      const closeVars = (content.match(/\}\}/g) || []).length;
      if (openVars !== closeVars) {
        findings.push({
          severity: "error",
          category: "prompt",
          file: f.rel,
          code: "BROKEN_TEMPLATE_VARS",
          message: `Unbalanced template braces in ${f.rel} (${openVars} '{{' vs ${closeVars} '}}')`,
        });
      }

      if (content.length > 60000) {
        findings.push({
          severity: "warn",
          category: "prompt",
          file: f.rel,
          code: "BLOATED_CONTEXT",
          message: `${f.rel} is ${content.length} chars (bloated agent context reduces tool-calling reliability)`,
        });
      }

      for (const rule of PROMPT_INJECTION_RULES) {
        if (rule.regex.test(content)) {
          findings.push({
            severity: "error",
            category: "prompt",
            file: f.rel,
            code: rule.id,
            message: rule.message,
          });
        }
      }
    }

    // Secret scanning (skip .env.example, test fixtures, and properly gitignored local .env files)
    const isSafelyGitignoredEnv = isEnvFile && !isEnvExample && isEnvGitignored;
    if (!isEnvExample && !isTestOrFixture && !isSafelyGitignoredEnv) {
      for (const rule of SECRET_RULES) {
        rule.regex.lastIndex = 0;
        if (rule.regex.test(content)) {
          findings.push({
            severity: "error",
            category: "secrets",
            file: f.rel,
            code: rule.id,
            message: rule.message,
          });
        }
      }
    }

    // Check deprecated Alfajores / Baklava patterns (skip constants.mjs itself & tests)
    if (!isTestOrFixture && !f.rel.endsWith("constants.mjs") && !f.rel.endsWith("repo-audit.mjs")) {
      for (const dep of DEPRECATED_CELO_PATTERNS) {
        if (dep.pattern.test(content)) {
          findings.push({
            severity: "warn",
            category: "celo-config",
            file: f.rel,
            code: dep.id,
            message: dep.message,
          });
        }
      }
    }

    // Collect 0x EVM addresses referenced in configs / skills / source
    if (!isTestOrFixture && !isEnvFile) {
      const matches = content.match(/\b0x[a-fA-F0-9]{40}\b/g) || [];
      for (const rawAddr of matches) {
        const lower = rawAddr.toLowerCase();
        if (PLACEHOLDER_ADDRESS_PREFIXES.includes(lower)) continue;
        if (!discoveredAddresses.has(lower)) discoveredAddresses.set(lower, new Set());
        discoveredAddresses.get(lower).add(f.rel);
      }
    }
  }

  // .env vs .env.example parity check (envguard pattern)
  const envPath = path.join(rootDir, ".env");
  const envExamplePath = path.join(rootDir, ".env.example");
  if (fs.existsSync(envPath)) {
    if (!isEnvGitignored) {
      findings.push({
        severity: "error",
        category: "env",
        file: ".gitignore",
        code: "ENV_NOT_GITIGNORED",
        message: ".env exists in repository root but '.env' is not listed in .gitignore",
      });
    }
    if (fs.existsSync(envExamplePath)) {
      const envKeys = parseEnvKeys(fs.readFileSync(envPath, "utf8"));
      const exKeys = parseEnvKeys(fs.readFileSync(envExamplePath, "utf8"));
      for (const k of exKeys) {
        if (!envKeys.has(k)) {
          findings.push({
            severity: "warn",
            category: "env",
            file: ".env",
            code: "MISSING_ENV_KEY",
            message: `Key '${k}' from .env.example is missing in .env`,
          });
        }
      }
    }
  }

  // Verify discovered Celo addresses against canonical list and (optionally) live Celo RPC bytecode
  const addressReport = [];
  const checkOnChain = !options.offline;
  let unverifiedNonContractCount = 0;

  for (const [addr, fileSet] of discoveredAddresses.entries()) {
    const canonicalName = canonicalAddresses.get(addr) || null;
    let codeBytes = null;
    if (checkOnChain && !canonicalName && addressReport.length < 25) {
      try {
        codeBytes = await getCodeSize(net.rpcUrl, addr);
        if (codeBytes === 0) {
          unverifiedNonContractCount++;
          findings.push({
            severity: "warn",
            category: "celo-contracts",
            file: [...fileSet].join(", "),
            code: "EOA_OR_EMPTY_ADDRESS",
            message: `Address ${addr} has 0 bytes of contract bytecode on ${net.name} (verify it is an EOA wallet and not a wrong-chain contract address)`,
          });
        }
      } catch (err) {
        findings.push({
          severity: "info",
          category: "celo-contracts",
          file: [...fileSet].join(", "),
          code: "RPC_CHECK_SKIPPED",
          message: `Could not query bytecode for ${addr}: ${err.message}`,
        });
      }
    }
    addressReport.push({
      address: addr,
      canonicalName,
      codeBytes: canonicalName ? "canonical" : codeBytes,
      files: [...fileSet],
    });
  }

  const secretErrors = findings.filter((f) => f.category === "secrets" && f.severity === "error").length;
  const promptErrors = findings.filter((f) => f.category === "prompt" && f.severity === "error").length;
  const totalErrors = findings.filter((f) => f.severity === "error").length;
  const totalWarnings = findings.filter((f) => f.severity === "warn").length;

  let checksBitmap = 0;
  if (secretErrors === 0) checksBitmap |= CHECK_BITS.NO_SECRET_LEAKS;
  if (promptErrors === 0) checksBitmap |= CHECK_BITS.SKILL_PROMPT_SAFE;
  if (unverifiedNonContractCount === 0) checksBitmap |= CHECK_BITS.CELO_CONTRACTS_VERIFIED;

  const score = Math.max(0, 100 - totalErrors * 25 - totalWarnings * 5);
  const contentHash = fileHashes.length > 0 ? keccak256(fileHashes.sort().join("|")) : keccak256(rootDir);

  return {
    directory: rootDir,
    network: net.name,
    chainId: net.chainId,
    filesScanned: files.length,
    skillFiles,
    contentHash,
    addressesFound: addressReport,
    checksBitmap,
    score,
    passed: totalErrors === 0,
    summary: {
      errors: totalErrors,
      warnings: totalWarnings,
      info: findings.filter((f) => f.severity === "info").length,
    },
    findings,
  };
}
