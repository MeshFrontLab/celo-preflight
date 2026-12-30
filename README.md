# Celo Preflight (`@meshfront/celo-preflight`)

**Zero-dependency preflight security verifier, Model Context Protocol (MCP) counterparty guard, and on-chain attestation protocol for Celo AI agents.**

Built by **MeshFrontLab** (Meshfront Ltd), extending our open-source agent tooling stack (`prompt-lint`, `secret-sweep`, `envguard`, `mapin`) directly onto **Celo Mainnet (Chain ID 42220)**.

---

## Why This Exists

Autonomous AI agents operating on Celo increasingly interact with unknown counterparties via **ERC-8004**, **Self Agent ID (SAID)**, **MCP servers**, **x402** micro-payments, and **`SKILL.md`** packages (such as `celo-org/celopedia-skills`).

Scanning live Celo Mainnet ERC-8004 registrations (`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`) immediately exposes real production hygiene gaps in the wild:
- **Placeholder manifests on mainnet:** Registered agents pointing `tokenURI` to literal `YOUR_USER/YOUR_REPO` template URLs (e.g., ERC-8004 Agent `#3`).
- **Malformed multi-domain endpoints:** Comma-joined hostnames (`https://domainA,domainB/...`) that break standard HTTP/MCP clients (e.g., Agent `#5`).
- **Unlinked registration IDs:** Manifests with `agentId: null` where builders forgot to backfill minted token IDs (e.g., Agent `#0`).
- **Gzip-compressed inline data URIs:** Custom `data:application/json;enc=gzip;level=6;base64,...` encodings (e.g., Agent `#1`) that break naive JSON parsers.
- **Post-audit URI drift:** An agent can register a benign `agentURI` today and silently swap it to a malicious endpoint tomorrow.

**Celo Preflight** closes both halves of this trust gap:
1. **Build-Time & Pre-Registration Preflight (Zero-Dep CLI + GitHub Action):** Audits agent repos (`SKILL.md`, `AGENTS.md`, `.env`, leaked keys, deprecated Alfajores testnet configs, and live Celo Mainnet contract bytecode).
2. **Runtime Counterparty Guard (On-Chain Celo Contract + MCP Server):** Anchors deterministic, hash-pinned audit receipts in `CeloPreflightRegistry.sol` on Celo Mainnet. Before Agent A pays Agent B via x402 or delegates an MCP tool call, a single `verifyCounterparty(agentId, ...)` call verifies:
   - The agent has an unrevoked preflight attestation meeting minimum score, check bitmask, and freshness requirements.
   - **Live cross-contract URI drift protection:** Reads `tokenURI(agentId)` directly from Celo's ERC-8004 registry and compares `keccak256(liveURI)` against the audited `uriHash`. If the agent changed its URI after audit, verification immediately fails with `REASON_URI_DRIFT` (`5`).
   - **Live ownership protection:** Detects ERC-8004 NFT transfer (`REASON_OWNER_CHANGED`, `4`).
   - **Live Self Agent ID (SAID) verification:** Optionally requires live `SelfAgentRegistry.balanceOf(owner) > 0` (`REASON_MISSING_HUMAN_PROOF`, `9`).
   - **Non-custodial by design:** Holds zero user funds and requires zero token approvals.

---

## Architecture

```
+-------------------------------------------------------------------+
|  Build-Time & CI (Developer / Coding Agent)                       |
|  npx github:MeshFrontLab/celo-preflight audit .                   |
|  - SKILL.md / AGENTS.md safety & broken {{var}} detection         |
|  - Secret & private key leak scan + .env / .gitignore parity      |
|  - Deprecated Alfajores testnet config detection                  |
|  - Live Celo Mainnet bytecode check (eth_getCode)                 |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  On-Chain Layer: Celo Mainnet (Chain ID 42220)                    |
|  CeloPreflightRegistry.sol                                        |
|   |-- reads live ownerOf() & tokenURI() -> ERC-8004 (0x8004A169..) |
|   |-- reads live balanceOf()            -> SelfAgentRegistry SAID |
|   |-- reads live balanceOf()            -> Celo Agent Visa        |
|   |-- stores AgentAttestation + SkillAttestation                  |
|   +-- exposes verifyCounterparty() & verifySkillPackage()         |
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|  Runtime Layer (Autonomous Agent / MCP Client / x402 Payer)       |
|  npx github:MeshFrontLab/celo-preflight mcp                       |
|  Tools: verify_celo_counterparty | audit_celo_agent               |
|         audit_celo_repo          | verify_celo_skill_package      |
+-------------------------------------------------------------------+
```

---

## Canonical Celo Mainnet Contracts (Chain ID 42220)

| Contract | Address |
| --- | --- |
| **CeloPreflightRegistry** | `0xba5ea9218d11ba02ea2df7d1ed70e991843c252c` ([Celoscan](https://celoscan.io/address/0xba5ea9218d11ba02ea2df7d1ed70e991843c252c)) |
| **ERC-8004 Agent ID** | `#10370` ([Registration Tx](https://celoscan.io/tx/0xee4249c6d622bd976a1633d68ba3e9705f1fa19100b00f72d61ab6f99513ce09)) |
| **ERC-8004 Identity Registry** | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |
| **SelfAgentRegistry (SAID)** | `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` |
| **SelfValidationRegistry** | `0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577` |
| **SelfReputationRegistry** | `0x69Da18CF4Ac27121FD99cEB06e38c3DC78F363f4` |
| **Celo Agent Visa** | `0xCa97f7586CF9De62B8ca516d7Ee25f6AEae5e109` |
| **USDC (Celo)** | `0xcebA9300f2b948710d2653dD7B07f33A8B32118C` |
| **USDm (Mento USD)** | `0x765DE816845861e75A25fCA122bb6898B8B1282a` |

---

## Quick Start (Zero Runtime Dependencies)

Requires Node.js >= 20. Zero external npm dependencies are required to run the CLI, SDK, or MCP server.

```bash
# 1. Check live Celo Mainnet RPC status
npx github:MeshFrontLab/celo-preflight status

# 2. Audit a local Celo agent repo (SKILL.md, .env, secrets, Celo addresses)
npx github:MeshFrontLab/celo-preflight audit .

# 3. Audit a live ERC-8004 agent on Celo Mainnet
npx github:MeshFrontLab/celo-preflight agent 0

# 4. Scan ERC-8004 agents 0..10 on Celo Mainnet
npx github:MeshFrontLab/celo-preflight scan 0 10

# 5. Verify a counterparty agent against CeloPreflightRegistry on-chain
npx github:MeshFrontLab/celo-preflight verify 0 --registry <REGISTRY_ADDRESS> --min-score 60

# 6. Start the MCP stdio server for Claude Code / Cursor / Codex / OpenClaw
npx github:MeshFrontLab/celo-preflight mcp
```

### Programmatic SDK Usage
```js
import { auditAgentOnChain, auditRepository, verifyCounterpartyOnChain, CHECK_BITS } from "@meshfront/celo-preflight";

// Verify counterparty before paying via x402
const guard = await verifyCounterpartyOnChain(0, {
  network: "mainnet",
  registry: process.env.CELO_PREFLIGHT_REGISTRY,
  minScore: 70,
  requiredChecksMask: CHECK_BITS.ERC8004_REGISTERED | CHECK_BITS.URI_SCHEMA_VALID,
  requireHumanProof: false,
});

if (!guard.safe) {
  throw new Error(`Blocked counterparty Agent #0: ${guard.reason}`);
}
```

### Drop-In x402 Payment Guard Middleware
Wrap any x402 agent client with `createGuardedX402Fetch` so EIP-3009 USDC/USDm settlement is automatically blocked if the seller fails CeloPreflightRegistry checks or mutates its `tokenURI`:
```js
import { createGuardedX402Fetch } from "@meshfront/celo-preflight/x402";

const safeFetch = createGuardedX402Fetch({
  minScore: 70,
  requireHumanProof: false,
  onPay402: async (url, init, res, verification) => {
    // Only executes after CeloPreflightRegistry.verifyCounterparty() returns safe=true
    return payWithX402(url, init, res);
  },
});
```

### GitHub Action Usage
```yaml
- uses: MeshFrontLab/celo-preflight@main
  with:
    directory: "."
    network: "mainnet"
```

### vet402 delivery records (optional)

Set `VET402_API_KEY` before `celo-preflight agent` or the MCP tool `audit_celo_agent`. Each probed URL that returns HTTP 402 triggers one [vet402](https://vet402.com) lookup on Celo (`eip155:42220`). JSON adds `endpointProbes.results[].vet402`: `{ "recommendation": "ALLOW" | "WARN" | "BLOCK" | null }` (`null` means no record yet) or `{ "unavailable": true }`. Without the key the CLI and JSON match the prior release.

```bash
VET402_API_KEY=your_key npx github:MeshFrontLab/celo-preflight agent 9883
```

---

## Smart Contract Security Invariants & Bitmask Spec

`CeloPreflightRegistry.sol` enforces five key security invariants:
1. **Truthful On-Chain Bitmask Enforcement:** Even if an auditor passes `CHECK_SELF_HUMAN_BACKED` or `CHECK_AGENT_VISA_HOLDER`, the contract overrides those bits on-chain from live `SelfAgentRegistry.balanceOf(owner)` and `CeloAgentVisa.balanceOf(owner)` reads. Auditors cannot spoof human-proof or visa status.
2. **Automatic URI Drift Invalidation:** Every `attestAgent` call snapshots `keccak256(bytes(tokenURI(agentId)))` on-chain directly from `erc8004Registry`. Every `verifyCounterparty` call re-reads `tokenURI(agentId)` live and rejects immediately if mutated (`REASON_URI_DRIFT = 5`).
3. **Permissionless + Canonical Dual Model:** Anyone can submit permissionless attestations (queryable via `verifyCounterpartyByAuditor`), while only `trustedAuditors` update `_canonicalAgentAttestations` (preventing spam overwrite attacks).
4. **Non-Custodial Surface:** No payable functions, no ERC-20 custody, no upgrade proxy risks, immutable registry pointers.
5. **Skill Package Supply-Chain Pinning:** `attestSkillPackage` + `verifySkillPackage` allow agents to verify the exact `keccak256` hash of a `SKILL.md` or MCP bundle on-chain before loading it into context.

### Preflight Check Bitmask (`uint32`)
| Bit | Constant | Meaning |
| --- | --- | --- |
| `0` | `CHECK_ERC8004_REGISTERED` | Registered in Celo ERC-8004 Identity Registry (enforced on-chain) |
| `1` | `CHECK_URI_SCHEMA_VALID` | Conforms to EIP-8004 `registration-v1` JSON schema |
| `2` | `CHECK_URI_PAYLOAD_DECODABLE` | HTTPS, IPFS, `data:base64`, or `data:enc=gzip;base64` decodes cleanly |
| `3` | `CHECK_ENDPOINTS_REACHABLE` | Declared A2A / MCP / web service endpoints respond cleanly |
| `4` | `CHECK_X402_COMPLIANT` | Declares or returns valid x402 payment requirements |
| `5` | `CHECK_CELO_CONTRACTS_VERIFIED` | Referenced Celo addresses verified as canonical or live bytecode |
| `6` | `CHECK_NO_SECRET_LEAKS` | Zero leaked private keys, mnemonics, or API tokens |
| `7` | `CHECK_SKILL_PROMPT_SAFE` | `SKILL.md` / `AGENTS.md` pass template & prompt-injection checks |
| `8` | `CHECK_SELF_HUMAN_BACKED` | Owner holds `SelfAgentRegistry` (`SAID`) token (enforced on-chain) |
| `9` | `CHECK_AGENT_VISA_HOLDER` | Owner holds `Celo Agent Visa` token (enforced on-chain) |

---

## Local Development, Compilation & Deployment

```bash
pnpm install
npm run compile          # Compiles CeloPreflightRegistry.sol with solc 0.8.28 (Paris EVM, viaIR)
npm test                 # Runs full local EVM contract tests + zero-dep SDK & MCP tests
npm run audit:self       # Runs preflight self-audit on this repository
npm run deploy:sepolia   # Deploy to Celo Sepolia Testnet (11142220)
npm run deploy:mainnet   # Deploy to Celo Mainnet (42220) & update docs/config.json
npm run verify:celoscan  # Submit Standard JSON Input verification to Celoscan
npm run register:erc8004 # Register Celo Preflight on Celo Mainnet ERC-8004
npm run attest:live      # Audit live Celo Mainnet ERC-8004 agents & anchor real attestations
```

---

## License

MIT License. Copyright (c) 2026 Meshfront Ltd (MeshFrontLab).

## Post-Quantum Security & Cryptographic Agility (NIST FIPS 203/204)

This repository ships MeshFrontLab's zero-dependency Post-Quantum security layer (`src/pq-security.mjs`) and a machine-readable CycloneDX 1.6 Cryptographic Bill of Materials ([cbom.json](cbom.json)):

- **HNDL Defense (NIST FIPS 203):** Native Node.js 24+ hybrid `X25519+ML-KEM-768` + `HKDF-SHA-256` + `AES-256-GCM` envelope encryption with AAD-bound suite headers and algorithm-downgrade rejection.
- **Hybrid Agile Receipts (NIST FIPS 204 + Hash-Based Fallback):** Dual-signed `Ed25519+ML-DSA-65` and zero-dependency `Ed25519+WOTS+-SHA256` envelopes with 32-byte `SHA3-256` `pqCommitment` anchors and payload-size budget guards.
- **Quantum-Readiness Auditing & CI Verification:** Deterministic `PASS / WARN / FAIL` scoring (Celo Mainnet ERC-8004 agent quantum-readiness auditing, hybrid Ed25519+ML-DSA-65 / WOTS+-SHA256 attestation co-signing, and X25519+ML-KEM-768 HNDL envelope encryption, exposed via MCP tool `celo_pq_readiness`) backed by automated CI round-trip, 1-bit tamper, downgrade, payload-budget, and `cbom.json` validation tests.
