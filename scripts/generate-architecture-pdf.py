# Generates a clean, crisp 2-page PDF architecture & milestone brief for Tally Question 21
# Pure Python stdlib (no reportlab/weasyprint required).
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets" / "celo-preflight-architecture-and-milestones.pdf"

def esc(s):
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

def build_page_stream(lines):
    ops = ["BT"]
    y = 748
    for kind, text in lines:
        if kind == "title":
            ops.append("0.04 0.13 0.10 rg")
            ops.append(f"/F2 18 Tf 54 {y} Td ({esc(text)}) Tj")
            y -= 24
        elif kind == "subtitle":
            ops.append("0.22 0.42 0.35 rg")
            ops.append(f"/F1 10.5 Tf 1 0 0 1 54 {y} Tm ({esc(text)}) Tj")
            y -= 20
        elif kind == "h2":
            y -= 8
            ops.append("0.06 0.25 0.18 rg")
            ops.append(f"/F2 12.5 Tf 1 0 0 1 54 {y} Tm ({esc(text)}) Tj")
            y -= 16
        elif kind == "body":
            ops.append("0.12 0.14 0.14 rg")
            ops.append(f"/F1 9.8 Tf 1 0 0 1 54 {y} Tm ({esc(text)}) Tj")
            y -= 13.5
        elif kind == "bullet":
            ops.append("0.12 0.14 0.14 rg")
            ops.append(f"/F1 9.6 Tf 1 0 0 1 66 {y} Tm ({esc('- ' + text)}) Tj")
            y -= 13.5
        elif kind == "mono":
            ops.append("0.10 0.20 0.16 rg")
            ops.append(f"/F3 8.8 Tf 1 0 0 1 64 {y} Tm ({esc(text)}) Tj")
            y -= 12.5
        elif kind == "gap":
            y -= 6
    ops.append("0.45 0.50 0.48 rg /F1 8.5 Tf 1 0 0 1 54 36 Tm (MeshFrontLab / Meshfront Ltd  |  https://github.com/MeshFrontLab/celo-preflight  |  Prezenti Season 3 Frontier Pool) Tj")
    ops.append("ET")
    return "\n".join(ops).encode("latin-1", errors="replace")

page1 = [
    ("title", "Celo Preflight: Architecture & Security Brief"),
    ("subtitle", "Prezenti Season 3 Frontier Pool  |  MeshFrontLab (Meshfront Ltd, Kaduna, Nigeria)  |  Dec 2026"),
    ("h2", "1. Problem Observed on Live Celo Mainnet (Chain ID 42220)"),
    ("body", "Celo has deployed core agent economy primitives on Mainnet: ERC-8004 Identity, Self Agent ID (SAID),"),
    ("body", "Celo Agent Visa, x402 (api.x402.celo.org), and celopedia-skills. Scanning live ERC-8004 registrations"),
    ("body", "(0x8004A169FB4a3325136EB29fA0ceB6D2e539a432) immediately exposed real production defects:"),
    ("bullet", "Agent #3 registered with a literal YOUR_USER/YOUR_REPO placeholder tokenURI."),
    ("bullet", "Agent #5 registered with comma-joined multi-domain hostnames that break standard HTTP/MCP clients."),
    ("bullet", "Agent #0 registered with agentId: null inside registrations[] (unbackfilled minted ID)."),
    ("bullet", "Agent #1 uses custom gzip-compressed inline data URIs (data:application/json;enc=gzip;base64)."),
    ("bullet", "Zero on-chain protection against post-audit URI drift before autonomous agents send x402 USDC/USDm."),
    ("h2", "2. System Architecture (Build-Time + On-Chain + Runtime MCP)"),
    ("body", "Celo Preflight extends MeshFrontLab's open-source zero-dependency agent utilities (prompt-lint,"),
    ("body", "secret-sweep, envguard, mapin) into a three-layer Celo Mainnet verification primitive:"),
    ("bullet", "Layer 1 (Build-Time CLI & GitHub Action): npx github:MeshFrontLab/celo-preflight audit . checks"),
    ("body", "    SKILL.md/AGENTS.md prompt safety, leaked keys, .env parity, Alfajores deprecation, and live bytecode."),
    ("bullet", "Layer 2 (On-Chain CeloPreflightRegistry.sol, solc 0.8.28): Non-custodial attestation registry wired"),
    ("body", "    directly to ERC-8004, SelfAgentRegistry (SAID), and Celo Agent Visa on Celo Mainnet."),
    ("bullet", "Layer 3 (Runtime MCP Guard): Zero-dep MCP 2024-11-05 stdio server (verify_celo_counterparty,"),
    ("body", "    audit_celo_agent, audit_celo_repo, verify_celo_skill_package) for Claude Code, Cursor, Codex, OpenClaw."),
    ("h2", "3. Smart Contract Security Invariants (Non-Custodial)"),
    ("bullet", "Truthful On-Chain Bitmask Enforcement: Contract overrides CHECK_SELF_HUMAN_BACKED and"),
    ("body", "    CHECK_AGENT_VISA_HOLDER from live balanceOf() calls; auditors cannot spoof human-backed flags."),
    ("bullet", "Live Cross-Contract URI Drift Invalidation: verifyCounterparty() re-reads live tokenURI(agentId)"),
    ("body", "    from ERC-8004 and compares keccak256(liveURI) to attested uriHash (rejects with REASON_URI_DRIFT=5)."),
    ("bullet", "Ownership Transfer Invalidation: Rejects immediately if ERC-8004 ownerOf() changed (code 4)."),
    ("bullet", "Permissionless vs Canonical Isolation: Anyone can publish third-party attestations without"),
    ("body", "    overwriting trusted canonical records used by default counterparty checks."),
    ("bullet", "Zero Fund Custody: No payable methods, no ERC-20 approvals, immutable Celo registry pointers."),
    ("h2", "4. Live Celo Mainnet Deployment & Canonical Integrations (Chain ID 42220)"),
    ("mono", "CeloPreflightRegistry:  0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C (Sourcify exact_match)"),
    ("mono", "ERC-8004 Agent ID:      #10370 (Celo Preflight Verifier, URI backfilled on-chain)"),
    ("mono", "ERC-8004 Identity:      0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"),
    ("mono", "SelfAgentRegistry SAID: 0xaC3DF9ABf80d0F5c020C06B04Cced27763355944"),
    ("mono", "Celo Agent Visa:        0xCa97f7586CF9De62B8ca516d7Ee25f6AEae5e109"),
]

page2 = [
    ("title", "4-Month Grant Roadmap, Distribution & Budget"),
    ("subtitle", "Requested Grant: $15,000 USDm (20% upfront after KYC/contract, 80% on verified Karma GAP milestones)"),
    ("h2", "5. Already Shipped & Live on Celo Mainnet in V0.1.0 (MIT License)"),
    ("bullet", "Deployed & Sourcify exact_match verified on Celo Mainnet: 0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C."),
    ("bullet", "18 live Celo Mainnet txs confirmed: deploy, ERC-8004 #10370 + URI backfill, 14 agent audits, 1 skill audit."),
    ("bullet", "Zero-dependency Node.js >=20 CLI, SDK, pure-JS Keccak-256 (cross-tested vs viem), and MCP server."),
    ("bullet", "Live explorer (https://meshfrontlab.github.io/celo-preflight/) + 8/8 passing CI tests + GitHub Action."),
    ("h2", "6. 4-Month Milestone Plan (Tracked on Karma GAP)"),
    ("body", "Milestone 1 (Month 1): Production npm Release, Deep Self & x402 Checks, Celopedia Integration"),
    ("bullet", "Publish @meshfront/celo-preflight to npm and register reusable GitHub Marketplace Action."),
    ("bullet", "Integrate live SelfValidationRegistry (freshness/blockAge) and SelfReputationRegistry (0-100 score)."),
    ("bullet", "Add deep x402 EIP-3009 payment requirement validator + USDC/USDm facilitator health checks."),
    ("bullet", "Submit SKILL.md verification integration PR to celo-org/celopedia-skills."),
    ("gap", ""),
    ("body", "Milestone 2 (Months 2 to 3): Automated Celo Mainnet Watchtower, Python SDK & Self ID Binding"),
    ("bullet", "Run scheduled open-source watchtower auditing every newly registered Celo ERC-8004 agent."),
    ("bullet", "Emit automated on-chain revocation / URI-drift alerts when audited agents mutate endpoints."),
    ("bullet", "Ship Python SDK + drop-in x402 client guard middleware so paying agents verify before settling."),
    ("bullet", "Complete NFC biometric passport enrollment and bind MeshFrontLab auditor key to Self Agent ID."),
    ("gap", ""),
    ("body", "Milestone 3 (Month 4): Ecosystem Activation, Workshops & Completion Report"),
    ("bullet", "Onboard 25+ verified Celo ERC-8004 agents and 10+ Celo SKILL.md/MCP repositories into CI/runtime."),
    ("bullet", "Deliver 2 hands-on Celo agent security workshops via Meshfront Learn / Celo Africa channels."),
    ("bullet", "Publish full completion report, public audit dataset, and on-chain metrics on Celo Forum & Karma GAP."),
    ("h2", "7. Agent Distribution & Activation Strategy"),
    ("body", "Agents discover infrastructure through machine-readable toolchains, not marketing banners:"),
    ("bullet", "Zero-dependency npx execution (proven across MeshFrontLab's prompt-lint, secret-sweep, envguard)."),
    ("bullet", "SKILL.md distribution inside celopedia-skills so coding agents invoke preflight automatically."),
    ("bullet", "MCP server + x402 client middleware so every paying agent checks CeloPreflightRegistry on-chain."),
    ("h2", "8. Indicative Budget Allocation ($15,000 USDm)"),
    ("bullet", "Core protocol, smart contract v2, SDK (TS + Python), and MCP guard engineering: $9,000 USDm"),
    ("bullet", "Automated Celo Mainnet watchtower infra, RPC/gas, and continuous auditing: $3,000 USDm"),
    ("bullet", "Documentation, Celopedia integration, developer workshops, and security review: $3,000 USDm"),
    ("body", "Zero spend on token listings, liquidity, general marketing, or non-technical overhead."),
]

def write_pdf(pages_streams, out_path):
    objs = []
    def add_obj(body_bytes):
        objs.append(body_bytes)
        return len(objs)

    f1 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    f2 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
    f3 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>")

    pages_id = add_obj(b"PLACEHOLDER_PAGES")
    page_ids = []
    for st in pages_streams:
        cid = add_obj(b"<< /Length " + str(len(st)).encode() + b" >>\nstream\n" + st + b"\nendstream")
        pid = add_obj(
            f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 {f1} 0 R /F2 {f2} 0 R /F3 {f3} 0 R >> >> "
            f"/Contents {cid} 0 R >>".encode()
        )
        page_ids.append(pid)

    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objs[pages_id - 1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode()
    catalog_id = add_obj(f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode())

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for i, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out.extend(f"{i} 0 obj\n".encode())
        out.extend(body)
        out.extend(b"\nendobj\n")

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n".encode())
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode())
    out.extend(f"trailer\n<< /Size {len(objs) + 1} /Root {catalog_id} 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode())
    out_path.write_bytes(out)
    print(f"Generated {out_path} ({len(out)} bytes)")

write_pdf([build_page_stream(page1), build_page_stream(page2)], OUT)
