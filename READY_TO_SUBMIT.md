# Prezenti Season 3 Frontier Pool: READY TO SUBMIT (`https://frontier.prezenti.xyz/`)

Everything technical is **already live, verified, and pushed**:
- Public Repo (CI green): `https://github.com/MeshFrontLab/celo-preflight`
- Live Mainnet Explorer: `https://meshfrontlab.github.io/celo-preflight/`
- Deployed Celo Mainnet Contract: `0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C` (Sourcify `exact_match`: `https://repo.sourcify.dev/42220/0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C`)
- ERC-8004 Registered Agent: `#10370` (`Celo Preflight Verifier`)
- 18 Live Celo Mainnet Transactions Confirmed (including 14 live ERC-8004 agent audits + 1 SKILL.md supply-chain attestation)

### Only 4 Personal Values You Need to Paste Into the Form
1. Your X account full URL (`https://x.com/...`) after posting the thread from `LAUNCH_ASSETS.md`.
2. Your Karma GAP project URL after creating `Celo Preflight` at `https://gap.karmahq.xyz/celo`.
3. Your X post (attach `assets/celo-preflight-demo.mp4` to Tweet 1 from `LAUNCH_ASSETS.md`) and Karma GAP project URL after approving gas on `https://www.karmahq.org/control-center`.
4. Your personal Celo L2 USDm receiving wallet address (MetaMask / Rabby / Valora) for Question 22.

*(Optional 30-second Celoscan UI source mirror: open `https://celoscan.io/address/0xba5ea9218d11ba02ea2df7d1ed70e991843c252c#code`, choose `Solidity (Standard-Json-Input)`, compiler `v0.8.28+commit.7893614a`, MIT license, upload `deployments/mainnet-standard-json-input.json`, and paste constructor args `0000000000000000000000008004a169fb4a3325136eb29fa0ceb6d2e539a432000000000000000000000000ac3df9abf80d0f5c020c06b04cced27763355944000000000000000000000000ca97f7586cf9de62b8ca516d7ee25f6aeae5e109`.)*

---

## Section 1: Exact Copy-Paste Answers for `https://frontier.prezenti.xyz/`

1. **Product name:**
   `Celo Preflight`
2. **Team name:**
   `MeshFrontLab (Meshfront Ltd)`
3. **Website:**
   `https://meshfrontlab.github.io/celo-preflight/` *(or custom domain `https://preflight.meshfrontlab.com`)*
4. **X Handle (must be full URL):**
   `https://x.com/o_optiq`
5. **KarmaGAP profile:**
   `https://www.karmahq.org/project/celo-preflight`
6. **Github:**
   `https://github.com/MeshFrontLab/celo-preflight`
7. **ERC-8004 registration:**
   `Celo Mainnet ERC-8004 Agent #10370 on 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432 (tx: https://celoscan.io/tx/0xee4249c6d622bd976a1633d68ba3e9705f1fa19100b00f72d61ab6f99513ce09). Note: Celo Preflight is also AI verification & developer infrastructure.`
8. **Is your project fully open source:**
   `Yes` *(MIT License)*
9. **Deployed on Celo mainnet:**
   `On Celo mainnet`
10. **Self Agent ID:**
    `Planning on using Self ID` *(Honest explanation in Additional Info: our smart contract `CeloPreflightRegistry.sol` and CLI/MCP server already read and verify `SelfAgentRegistry` `0xaC3DF9ABf80d0F5c020C06B04Cced27763355944` live on Celo Mainnet, and our lead applicant will bind our auditor key to a Self Agent ID (`SAID`) as soon as NFC biometric passport enrollment completes.)*
11. **Describe your project:**
    `Celo Preflight is a post-quantum hardened, zero-dependency preflight security verifier, Model Context Protocol (MCP) counterparty guard, and non-custodial on-chain attestation protocol for Celo AI agents. It extends MeshFrontLab's existing open-source developer security tools (prompt-lint, secret-sweep, envguard) directly onto Celo Mainnet (Chain ID 42220). At build time, Celo Preflight audits agent repositories, SKILL.md / AGENTS.md files, .env parity, leaked keys, deprecated Alfajores configs, hardcoded Celo contract bytecode, and Post-Quantum cryptographic readiness (flagging exposed ECDSA keys, static upgrade authorities, and CycloneDX 1.6 cbom.json compliance while providing native NIST FIPS 203 X25519+ML-KEM-768 HNDL encryption and hybrid NIST FIPS 204 Ed25519+ML-DSA-65 / WOTS+-SHA256 receipt co-signing). At runtime, autonomous agents query our deployed CeloPreflightRegistry.sol contract via a single verifyCounterparty(agentId) call or MCP tool before executing an x402 payment or MCP delegation. Because CeloPreflightRegistry reads live ownerOf() and tokenURI() directly from Celo's ERC-8004 registry and live balanceOf() from SelfAgentRegistry (SAID) and Celo Agent Visa, any post-audit URI mutation (URI drift) or ownership transfer automatically invalidates the attestation on-chain.`
12. **Infrastructure focus (single-line field):**
    `Open-source CLI, GitHub Action, MCP counterparty guard server, and non-custodial Celo Mainnet attestation contract used by Celo agent builders and autonomous agents before shipping skills or paying counterparties via x402.`
13. **Verifiable onchain activity:**
    ```text
    Contract (Celo Mainnet, Chain ID 42220, Sourcify exact_match verified):
    - CeloPreflightRegistry: 0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C
      Celoscan: https://celoscan.io/address/0xba5ea9218d11ba02ea2df7d1ed70e991843c252c
      Sourcify Verified Source: https://repo.sourcify.dev/42220/0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C
    - Deploy Tx: https://celoscan.io/tx/0xa163f14f969dec329ee07a62d86f70c92b46c11f9006cfd8b40572bc875949d8
    - ERC-8004 Registration Tx (Agent #10370): https://celoscan.io/tx/0xee4249c6d622bd976a1633d68ba3e9705f1fa19100b00f72d61ab6f99513ce09
    - ERC-8004 URI Backfill Tx (Agent #10370): https://celoscan.io/tx/0x638a7cd83f8f25858d7761e97f1bc02fab75aa99fefb45bc11382289c7bf3228

    15 Real Ecosystem Preflight Attestations on Celo Mainnet (auditing live ERC-8004 agents & SKILL.md):
    - Agent #0 (ClawNews, score 73/100): https://celoscan.io/tx/0xab4e824737551987328c51109a6181c759559b05498997011a4dfd86ace24c43
    - Agent #1 (Arron C., score 73/100): https://celoscan.io/tx/0x85a4ed408835a26b3a0d7cd419bf7ddbc6abee1319613af3d78fbd414340a160
    - Agent #2 (Arca, score 75/100): https://celoscan.io/tx/0x071e9124d8eb08a8accdafe944d5ba4c0ec6debe355f3849fec532018578bfb4
    - Agent #3 (unnamed, score 0/100 - placeholder URL): https://celoscan.io/tx/0x3c0a42587580108131736edac2e15c221ad1058f66ba45e43eec150356b31c12
    - Agent #4 (CeloFX Legacy, score 85/100): https://celoscan.io/tx/0xbbaf89b412f05087c4bdea5b6ed74e825ac472a911ea09e78abfdffd35d37c92
    - Agent #5 (unnamed, score 0/100 - comma-joined host): https://celoscan.io/tx/0x8c94e598d0bd66f92f4cbef16d8b49f1cf83917b3df07b932c1bb867e369c69c
    - Agent #6 (unnamed, score 5/100): https://celoscan.io/tx/0x27f03f8f88b7ccd4e3b7e5ff0764b781549e18385fcbeefcfefa8a3c19f33cd8
    - Agent #7 (MyDay Guardian, score 58/100): https://celoscan.io/tx/0x04da2b7be448f5e0bbf7a87399c243c209c9e21275e8fda758cccbb5c5b0c330
    - Agent #8 (unnamed, score 0/100): https://celoscan.io/tx/0x7fd088e0f86f369ff9660f0e5ad08adc1d49b19f9c313d5b440a21b8b88db91a
    - Agent #9 (unnamed, score 0/100): https://celoscan.io/tx/0x371640b658546e0096c7aeedef9cec559297a7206debf15c1b27d28d0ad7e0c0
    - Agent #10 (CeloFX, score 85/100): https://celoscan.io/tx/0xa5298d4d519fc0aca3f212ace383a314e76b0652cf8c25db4202bfe0809fdf46
    - Agent #15 (unnamed, score 5/100): https://celoscan.io/tx/0xc2e6121c154d52412774f0351224b7e28b246bb8c9f2f7f70929458bd6c36553
    - Agent #20 (unnamed, score 5/100): https://celoscan.io/tx/0x5cc90d2cc90bf4afd20bdfbd463f1f7648c5b17f9c603951baf336f40543fb32
    - Agent #10370 (Celo Preflight Verifier, score 75/100): https://celoscan.io/tx/0x3c37c2cf60607aa52ce803f7f641f0e0ced9b658ebe780b00ebc8924ca39ed6b
    - Skill Package github:MeshFrontLab/celo-preflight (score 80/100): https://celoscan.io/tx/0x38db788e392a3791a412315c4af61de0bc6510fc8df1f8cc525e737b0131d604

    Notable live mainnet defects caught and anchored on-chain by our tool:
    - ERC-8004 Agent #3: literal YOUR_USER/YOUR_REPO placeholder tokenURI
    - ERC-8004 Agent #5: malformed comma-joined multi-domain URL
    - ERC-8004 Agent #0: agentId: null inside registrations[]
    - ERC-8004 Agent #1: gzip-compressed inline data URI (decoded cleanly via built-in zlib)
    ```
14. **Please include a demo, if possible:**
    `https://meshfrontlab.github.io/celo-preflight/#demo` *(58-second HD product demo embedded on live explorer + direct MP4 at `https://meshfrontlab.github.io/celo-preflight/demo.mp4`)*
15. **How do you plan on getting agents to use your product, and what does the activation path look like for the first 10 to 100 users?**
    `Activation follows a zero-friction, three-step developer and agent funnel:
    1. Zero-install CLI & GitHub Action (first 10 to 30 builders): Any Celo builder runs "npx github:MeshFrontLab/celo-preflight audit ." or adds our 4-line GitHub Action to catch leaked keys, deprecated Alfajores configs, and malformed ERC-8004 manifests before mainnet deploy.
    2. Native SKILL.md & Celopedia integration (builders 30 to 60): Because Celo Preflight ships a standard SKILL.md compatible with celo-org/celopedia-skills, coding agents (Claude Code, Cursor, Codex, OpenClaw) automatically run preflight checks when scaffolding Celo agents. We will submit a PR/integration guide to celopedia-skills and host hands-on builder workshops through Meshfront Learn and Celo developer communities.
    3. Autonomous runtime MCP & x402 guard (agents 60 to 100+): We publish an open MCP server ("npx github:MeshFrontLab/celo-preflight mcp") and a 5-line x402 client wrapper so autonomous paying agents call verify_celo_counterparty(agentId) on Celo Mainnet before sending USDC/USDm, turning every audited ERC-8004 agent into an automatic referral surface.`
16. **What is your distribution strategy, and what examples can you point to from this project or prior work where you have actually done it?**
    `Agents find and propagate developer tools through three machine-readable channels: zero-dependency npx packages, SKILL.md manifests, and MCP tool registries. Rather than pitching a standalone web portal that agents must be manually told about, we embed Celo Preflight directly inside the toolchains agents already read at startup (SKILL.md, .mcp.json, GitHub Actions, and on-chain ERC-8004 metadata).
    Prior proven execution at MeshFrontLab (github.com/MeshFrontLab, meshfrontlab.com): we already built and shipped four zero-dependency MIT-licensed npx agent & developer utilities (prompt-lint for SKILL.md/CLAUDE.md/AGENTS.md, secret-sweep for pre-commit leak scanning, envguard for .env validation, and mapin for agent-aware repo task maps), alongside technical courses on MCP and agent workflows through Meshfront Learn. Celo Preflight brings that exact zero-dependency distribution engine onto Celo Mainnet and pairs it with verifiable on-chain attestations that other protocols (such as x402 facilitators, agent marketplaces, and smart agent wallets) can query directly on-chain.`
17. **Who have you worked with before with the Celo ecosystem?**
    `None of the above` *(Always be 100% honest here)*
18. **Clear contribution to the ecosystem:**
    `Celo has already deployed foundational agent primitives on Mainnet: ERC-8004 Identity, Self Agent ID (SAID), Celo Agent Visa, x402 (api.x402.celo.org), and celopedia-skills. However, our live scan of Celo Mainnet ERC-8004 Agents #0 to #20 immediately showed that builders are shipping broken placeholder URIs, comma-joined hostnames, unlinked registration IDs, and unverified endpoints, and paying agents have no trustless way to detect post-audit URI tampering before spending USDC/USDm. Celo Preflight adds the missing security verification and supply-chain attestation layer natively anchored on Celo Mainnet, raising the reliability of every ERC-8004 agent and SKILL.md package in the ecosystem without introducing any fund-custody risk.`
19. **Technical credibility:**
    `Celo Preflight is engineered for minimal attack surface and maximum verifiability:
    - Zero runtime npm dependencies: pure Node.js >=20 ESM with our own pure-JS Keccak-256 (cross-tested against viem across all vectors), minimal ABI encoder/decoder, built-in node:zlib gzip URI decoder (handling live Celo Agent #1's enc=gzip data URI), and a native MCP 2024-11-05 JSON-RPC stdio server.
    - Non-custodial Solidity contract (CeloPreflightRegistry.sol, solc 0.8.28, Paris EVM, viaIR): enforces truthful on-chain bitmasks by overriding CHECK_SELF_HUMAN_BACKED and CHECK_AGENT_VISA_HOLDER directly from live SelfAgentRegistry and CeloAgentVisa balanceOf() calls so auditors cannot spoof human proof. Performs live cross-contract ERC-8004 ownerOf() and keccak256(tokenURI()) verification on every verifyCounterparty() call to catch post-audit URI drift and ownership transfers in real time. Separates permissionless third-party attestations from trusted canonical attestations to prevent overwrite griefing.
    - Automated test suite: full local EVM contract tests (@ethereumjs/vm) covering URI drift, ownership transfer, expiry, revocation, spoofed bitmask stripping, batch attestations, and skill package hash pinning, plus SDK/MCP unit tests running in GitHub Actions CI.`
20. **Additional information you consider relevant (Requested Grant & 4-Month Milestones):**
    `Requested Grant: $15,000 USDm (standard Prezenti Season 3 Frontier 20% upfront / 80% upon verified milestone delivery over 4 months; tracked publicly on Karma GAP).
    Self ID Note: Our lead applicant holds a standard national ID and is enrolling for an NFC biometric passport to mint our own auditor SAID. Meanwhile, CeloPreflightRegistry.sol and our CLI/MCP server already verify SelfAgentRegistry (0xaC3DF9AB...) live on Celo Mainnet.

    4-Month Milestone Plan (also mirrored on Karma GAP):
    - Milestone 1 (Month 1, V1.1 Production & npm/CI Release): Publish @meshfront/celo-preflight to npm, integrate live SelfValidationRegistry (0x71a025e0...) and SelfReputationRegistry (0x69Da18CF...) reads, add deep x402 EIP-3009 header & dry-run settlement verification, and submit SKILL.md integration PR to celo-org/celopedia-skills.
    - Milestone 2 (Month 2 to 3, Automated Watchtower & Multi-Auditor Network): Deploy scheduled Celo Mainnet ERC-8004 watchtower auditing all newly minted agents and emitting on-chain URI-drift alerts, ship Python SDK + x402 client middleware plugin, and bind auditor key to Self Agent ID (SAID).
    - Milestone 3 (Month 4, Ecosystem Adoption & Verification): Onboard at least 25 verified Celo ERC-8004 agents and 10 open-source Celo SKILL.md / MCP repositories running Celo Preflight CI or runtime counterparty guards, run 2 technical builder workshops via Meshfront Learn / Celo Africa developer channels, and publish full open-source completion report on Celo Forum and Karma GAP.`
21. **Option to upload a file if needed:**
    Upload `assets/celo-preflight-architecture-and-milestones.pdf` (2-page architecture, security invariants, live Celo Mainnet deployment details, and 4-month milestone brief).
22. **Grant delivery section:**
    * **Grant Policies understanding:** `Yes` *(read `https://prezenti.notion.site/Legal-Documents-c8d9e7f23a444414bcb6a17e32b16652` first)*
    * **Name of lead applicant (for KYC):** `Genesis Solomon Dawah`
    * **Email of lead applicant:** `genesissolomondwh@gmail.com`
    * **Country company is registered:** `Nigeria` *(Meshfront Ltd)*
    * **Tech category:** `AI`
    * **Your logo:** Upload `assets/logo.png`
    * **Grant L2 Delivery Address:** `<YOUR_CELO_MAINNET_L2_ADDRESS_FOR_USDM>`
