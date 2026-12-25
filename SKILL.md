---
name: celo-preflight
description: Verify Celo ERC-8004 agents, Self Agent ID human proofs, x402 payment endpoints, Celo Mainnet contract bytecode, and SKILL.md / AGENTS.md safety before deploying or delegating funds on Celo.
---

# Celo Preflight Skill

Use `@meshfront/celo-preflight` whenever building, auditing, or interacting with autonomous AI agents on **Celo Mainnet (Chain ID 42220)** or **Celo Sepolia (Chain ID 11142220)**.

## When to Use This Skill
1. **Before paying or delegating to another Celo agent (x402 / A2A / MCP):** Run `verify_celo_counterparty` or `celo-preflight verify <agentId>` to verify the counterparty holds a valid, unrevoked preflight attestation in `CeloPreflightRegistry` with **zero live URI drift** and **zero unauthorized ownership transfer**.
2. **Before shipping or registering a Celo agent:** Run `celo-preflight audit .` to verify no private keys or secrets are leaked, `.env` is gitignored, deprecated Alfajores testnet configs are removed, `SKILL.md` templates are safe, and hardcoded Celo contract addresses match canonical Celo Mainnet bytecode.
3. **When auditing live ERC-8004 registrations:** Run `celo-preflight agent <id>` or `celo-preflight scan 0 20` to decode `https://`, `ipfs://`, `data:base64`, and `data:enc=gzip;base64` agent manifests and catch placeholder URIs or malformed hosts.

## Quick Commands (Zero Dependencies)
```bash
# Audit local Celo agent repository
npx github:MeshFrontLab/celo-preflight audit .

# Audit a live ERC-8004 agent on Celo Mainnet
npx github:MeshFrontLab/celo-preflight agent 0

# Scan a range of ERC-8004 agents on Celo Mainnet
npx github:MeshFrontLab/celo-preflight scan 0 10

# Query on-chain CeloPreflightRegistry counterparty verification
npx github:MeshFrontLab/celo-preflight verify 0 --registry <REGISTRY_ADDRESS> --min-score 60

# Start MCP stdio server for Claude Code / Cursor / Codex / OpenClaw
npx github:MeshFrontLab/celo-preflight mcp
```

## MCP Configuration
Add to `.mcp.json` or Claude/Cursor MCP config:
```json
{
  "mcpServers": {
    "celo-preflight": {
      "command": "npx",
      "args": ["-y", "github:MeshFrontLab/celo-preflight", "mcp"]
    }
  }
}
```

## Canonical Celo Mainnet Contracts (Chain ID 42220)
- ERC-8004 Identity Registry: `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`
- SelfAgentRegistry (SAID): `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944`
- SelfValidationRegistry: `0x71a025e0e338EAbcB45154F8b8CA50b41e7A0577`
- SelfReputationRegistry: `0x69Da18CF4Ac27121FD99cEB06e38c3DC78F363f4`
- Celo Agent Visa: `0xCa97f7586CF9De62B8ca516d7Ee25f6AEae5e109`
- USDC: `0xcebA9300f2b948710d2653dD7B07f33A8B32118C`
- USDm: `0x765DE816845861e75A25fCA122bb6898B8B1282a`
