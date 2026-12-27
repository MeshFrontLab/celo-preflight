# Celo Preflight: Launch Assets (X Thread, 2-Minute Demo Script, Karma GAP Copy)

---

## 1. Ready-to-Paste X Launch Thread

**Tweet 1/4 (Attach `assets/celo-preflight-demo.mp4` directly to this tweet!):**
We just shipped Celo Preflight (@meshfront/celo-preflight) on Celo Mainnet (Chain ID 42220): a zero-dependency preflight security verifier, MCP counterparty guard, and non-custodial on-chain attestation registry for Celo ERC-8004 agents, Self Agent ID, x402, and SKILL.md packages.

Live Explorer & Demo: https://meshfrontlab.github.io/celo-preflight/
GitHub: https://github.com/MeshFrontLab/celo-preflight

**Tweet 2/4:**
Why we built it: we scanned live Celo Mainnet ERC-8004 registrations (0x8004A169...a432) and immediately found real production defects in the wild:
- Agent #3: literal YOUR_USER/YOUR_REPO placeholder tokenURI
- Agent #5: malformed comma-joined multi-domain URL
- Agent #0: agentId: null inside registrations[]
- Agent #1: custom enc=gzip inline data URI

**Tweet 3/4:**
CeloPreflightRegistry.sol closes the runtime trust gap before an agent pays another agent via x402:
- Reads live ownerOf() & tokenURI() from Celo ERC-8004 on every verifyCounterparty() call
- Auto-invalidates on post-audit URI drift or ownership transfer
- Enforces live SelfAgentRegistry (SAID) & Celo Agent Visa bitmasks on-chain so auditors cannot spoof human proof

Contract on Celoscan: https://celoscan.io/address/0xba5ea9218d11ba02ea2df7d1ed70e991843c252c

**Tweet 4/4:**
Zero runtime npm dependencies. Works out of the box with Claude Code, Cursor, Codex, OpenClaw, and GitHub Actions:

`npx github:MeshFrontLab/celo-preflight scan 0 10`
`npx github:MeshFrontLab/celo-preflight audit .`
`npx github:MeshFrontLab/celo-preflight mcp`

Built by @MeshFrontLab for the @Celo @CeloDevs @PrezentiGrants @SelfProtocol agent economy. MIT licensed.

---

## 2. Exact 2-Minute Demo Video Script (Loom / OBS)

**0:00 - 0:25 (The Problem, Live Terminal):**
Run:
```bash
node bin/celo-preflight.mjs scan 0 5 --skip-probes
```
Say: "Hi, I'm Genesis from MeshFrontLab. When we scanned live ERC-8004 agents on Celo Mainnet, we immediately caught real defects: Agent #3 has a literal YOUR_USER/YOUR_REPO placeholder URI, Agent #5 has a broken comma-joined hostname, and Agent #1 uses a gzip-compressed inline URI that breaks naive parsers."

**0:25 - 0:55 (Build-Time Repo & SKILL.md Audit):**
Run:
```bash
npm run audit:self
```
Say: "Extending our existing MeshFrontLab tools (prompt-lint, secret-sweep, envguard), Celo Preflight audits any Celo agent repository, SKILL.md, .env config, and hardcoded Celo contract addresses with zero runtime dependencies. It also ships as a drop-in GitHub Action and MCP server."

**0:55 - 1:30 (On-Chain Celo Mainnet Contract & URI Drift Protection):**
Show `CeloPreflightRegistry` verified on Celoscan + the live attestation transactions in `deployments/mainnet-attestations.json`.
Say: "Our non-custodial CeloPreflightRegistry contract on Celo Mainnet reads ERC-8004 ownerOf and tokenURI live, plus SelfAgentRegistry and Celo Agent Visa balances. Auditors cannot spoof human-backed flags, and if an agent mutates its tokenURI after an audit, verifyCounterparty immediately rejects with REASON_URI_DRIFT before any x402 payment executes."

**1:30 - 2:00 (Live Explorer & Wrap-Up):**
Open `https://meshfrontlab.github.io/celo-preflight/`, click `Inspect Agent Live` on Agent `#0` and `#3`, show the live Celo Mainnet block height and Celoscan attestation links.
Say: "Everything is MIT open source, tested across 8 automated EVM and MCP tests, and live on Celo Mainnet today. Thanks for reviewing."

---

## 3. Ready-to-Paste Karma GAP Project Copy (`https://gap.karmahq.xyz/celo`)

- **Project Title:** `Celo Preflight`
- **Short Description:** `Zero-dependency preflight security verifier, MCP counterparty guard, and non-custodial on-chain attestation protocol for Celo ERC-8004, Self Agent ID, x402, and SKILL.md agents.`
- **GitHub:** `https://github.com/MeshFrontLab/celo-preflight`
- **Website:** `https://meshfrontlab.github.io/celo-preflight/`
- **Milestone 1 (Month 1):** `Production npm release (@meshfront/celo-preflight), live SelfValidationRegistry & SelfReputationRegistry integration, deep x402 EIP-3009 header verification, and SKILL.md PR to celo-org/celopedia-skills.`
- **Milestone 2 (Months 2 to 3):** `Automated Celo Mainnet ERC-8004 watchtower auditing newly minted agents with URI-drift revocation alerts, Python SDK + x402 client middleware plugin, and Self Agent ID (SAID) auditor binding.`
- **Milestone 3 (Month 4):** `Onboard 25+ verified Celo ERC-8004 agents and 10+ Celo SKILL.md/MCP repositories into CI/runtime preflight checks, deliver 2 technical workshops via Meshfront Learn / Celo Africa channels, and publish full completion report.`
