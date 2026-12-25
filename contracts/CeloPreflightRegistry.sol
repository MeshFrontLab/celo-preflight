// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal read interface for ERC-8004 Identity Registry and ERC-721 identity tokens on Celo.
interface IERC8004IdentityView {
    function ownerOf(uint256 tokenId) external view returns (address);
    function tokenURI(uint256 tokenId) external view returns (string memory);
    function balanceOf(address owner) external view returns (uint256);
}

/// @title CeloPreflightRegistry
/// @author Meshfront Ltd (MeshFrontLab)
/// @notice Non-custodial preflight security attestation and runtime counterparty verification registry
///         for Celo ERC-8004 autonomous agents, Self Agent ID (SAID), Celo Agent Visa, and SKILL.md / MCP packages.
/// @dev Performs live cross-contract URI drift detection against Celo's canonical ERC-8004 registry so
///      post-audit agentURI mutations automatically invalidate counterparty verification on-chain.
contract CeloPreflightRegistry {
    // -------------------------------------------------------------------------
    // Preflight Check Bitmask Constants
    // -------------------------------------------------------------------------
    uint32 public constant CHECK_ERC8004_REGISTERED      = 1 << 0; // Agent exists in canonical ERC-8004 registry
    uint32 public constant CHECK_URI_SCHEMA_VALID        = 1 << 1; // agentURI conforms to EIP-8004 registration-v1 JSON
    uint32 public constant CHECK_URI_PAYLOAD_DECODABLE   = 1 << 2; // HTTPS / data:base64 / data:enc=gzip payload decodes cleanly
    uint32 public constant CHECK_ENDPOINTS_REACHABLE     = 1 << 3; // Declared A2A / MCP / web service endpoints respond cleanly
    uint32 public constant CHECK_X402_COMPLIANT          = 1 << 4; // x402 payment headers & EIP-3009 tokens match Celo Mainnet
    uint32 public constant CHECK_CELO_CONTRACTS_VERIFIED = 1 << 5; // Referenced Celo addresses hold live bytecode on Chain ID 42220
    uint32 public constant CHECK_NO_SECRET_LEAKS         = 1 << 6; // Passed secret-sweep & envguard checks
    uint32 public constant CHECK_SKILL_PROMPT_SAFE       = 1 << 7; // Passed prompt-lint SKILL.md / AGENTS.md safety rules
    uint32 public constant CHECK_SELF_HUMAN_BACKED       = 1 << 8; // Owner holds Self Agent ID (SAID) soulbound proof-of-human
    uint32 public constant CHECK_AGENT_VISA_HOLDER       = 1 << 9; // Owner holds Celo Agent Visa

    // -------------------------------------------------------------------------
    // Verification Status / Rejection Reason Codes
    // -------------------------------------------------------------------------
    uint8 public constant STATUS_OK                   = 0;
    uint8 public constant REASON_NO_ATTESTATION       = 1;
    uint8 public constant REASON_REVOKED              = 2;
    uint8 public constant REASON_AGENT_NOT_REGISTERED = 3;
    uint8 public constant REASON_OWNER_CHANGED        = 4;
    uint8 public constant REASON_URI_DRIFT            = 5;
    uint8 public constant REASON_EXPIRED              = 6;
    uint8 public constant REASON_SCORE_TOO_LOW        = 7;
    uint8 public constant REASON_MISSING_CHECKS       = 8;
    uint8 public constant REASON_MISSING_HUMAN_PROOF  = 9;

    // -------------------------------------------------------------------------
    // Structs
    // -------------------------------------------------------------------------
    struct AgentAttestation {
        address auditor;
        address attestedOwner;
        bytes32 uriHash;
        bytes32 manifestHash;
        bytes32 reportHash;
        uint32 checksBitmap;
        uint8 score;
        uint64 attestedAt;
        bool humanBackedAtAudit;
        bool hasVisaAtAudit;
        bool revoked;
    }

    struct SkillAttestation {
        address auditor;
        bytes32 contentHash;
        bytes32 reportHash;
        uint32 checksBitmap;
        uint8 score;
        uint64 attestedAt;
        bool revoked;
        string version;
    }

    struct BatchAgentInput {
        uint256 agentId;
        bytes32 manifestHash;
        bytes32 reportHash;
        uint32 checksBitmap;
        uint8 score;
    }

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------
    error ZeroAddress();
    error NotAdmin();
    error ScoreOutOfRange(uint8 score);
    error EmptyHash();
    error EmptyBatch();
    error AgentNotRegistered(uint256 agentId);
    error AttestationNotFound();
    error NotAttestationAuditor();

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------
    event TrustedAuditorUpdated(address indexed auditor, bool trusted);
    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);

    event AgentPreflightAttested(
        uint256 indexed agentId,
        address indexed auditor,
        address indexed attestedOwner,
        bytes32 uriHash,
        bytes32 manifestHash,
        bytes32 reportHash,
        uint32 checksBitmap,
        uint8 score,
        bool humanBacked,
        bool canonical
    );

    event AgentAttestationRevoked(
        uint256 indexed agentId,
        address indexed auditor,
        string reason
    );

    event SkillPackageAttested(
        bytes32 indexed skillIdHash,
        address indexed auditor,
        string skillIdentifier,
        string version,
        bytes32 contentHash,
        bytes32 reportHash,
        uint32 checksBitmap,
        uint8 score,
        bool canonical
    );

    event SkillAttestationRevoked(
        bytes32 indexed skillIdHash,
        address indexed auditor,
        string reason
    );

    // -------------------------------------------------------------------------
    // Immutables & State
    // -------------------------------------------------------------------------
    address public immutable erc8004Registry;
    address public immutable selfAgentRegistry;
    address public immutable agentVisaRegistry;

    address public admin;
    uint256 public totalAgentAttestations;
    uint256 public totalSkillAttestations;

    mapping(address => bool) public trustedAuditors;

    // agentId => auditor => AgentAttestation
    mapping(uint256 => mapping(address => AgentAttestation)) private _agentAttestations;
    // agentId => latest canonical AgentAttestation (written by trustedAuditors)
    mapping(uint256 => AgentAttestation) private _canonicalAgentAttestations;

    // skillIdHash => auditor => SkillAttestation
    mapping(bytes32 => mapping(address => SkillAttestation)) private _skillAttestations;
    // skillIdHash => latest canonical SkillAttestation
    mapping(bytes32 => SkillAttestation) private _canonicalSkillAttestations;

    // -------------------------------------------------------------------------
    // Constructor & Admin
    // -------------------------------------------------------------------------
    constructor(
        address _erc8004Registry,
        address _selfAgentRegistry,
        address _agentVisaRegistry
    ) {
        if (_erc8004Registry == address(0)) revert ZeroAddress();
        erc8004Registry = _erc8004Registry;
        selfAgentRegistry = _selfAgentRegistry;
        agentVisaRegistry = _agentVisaRegistry;

        admin = msg.sender;
        trustedAuditors[msg.sender] = true;
        emit TrustedAuditorUpdated(msg.sender, true);
    }

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    function setTrustedAuditor(address auditor, bool trusted) external onlyAdmin {
        if (auditor == address(0)) revert ZeroAddress();
        trustedAuditors[auditor] = trusted;
        emit TrustedAuditorUpdated(auditor, trusted);
    }

    function transferAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert ZeroAddress();
        address prev = admin;
        admin = newAdmin;
        emit AdminTransferred(prev, newAdmin);
    }

    // -------------------------------------------------------------------------
    // Agent Preflight Attestation Logic
    // -------------------------------------------------------------------------

    /// @notice Anchors an on-chain preflight security attestation for a live Celo ERC-8004 agent.
    /// @dev Reads live ownerOf and tokenURI from Celo's ERC-8004 registry and checks SelfAgentRegistry / Agent Visa.
    function attestAgent(
        uint256 agentId,
        bytes32 manifestHash,
        bytes32 reportHash,
        uint32 checksBitmap,
        uint8 score
    ) external returns (bytes32 liveUriHash, bool humanBacked) {
        return _attestSingleAgent(agentId, manifestHash, reportHash, checksBitmap, score);
    }

    /// @notice Gas-optimized batch attestation for auditing multiple live ERC-8004 agents in one transaction.
    function batchAttestAgents(BatchAgentInput[] calldata items) external {
        uint256 len = items.length;
        if (len == 0) revert EmptyBatch();
        for (uint256 i = 0; i < len; ++i) {
            BatchAgentInput calldata item = items[i];
            _attestSingleAgent(
                item.agentId,
                item.manifestHash,
                item.reportHash,
                item.checksBitmap,
                item.score
            );
        }
    }

    function revokeAgentAttestation(uint256 agentId, string calldata reason) external {
        AgentAttestation storage att = _agentAttestations[agentId][msg.sender];
        if (att.attestedAt == 0) revert AttestationNotFound();
        att.revoked = true;

        AgentAttestation storage canon = _canonicalAgentAttestations[agentId];
        if (canon.auditor == msg.sender && canon.attestedAt > 0) {
            canon.revoked = true;
        }

        emit AgentAttestationRevoked(agentId, msg.sender, reason);
    }

    // -------------------------------------------------------------------------
    // Skill / MCP Package Supply-Chain Attestations
    // -------------------------------------------------------------------------

    /// @notice Anchors a supply-chain preflight attestation for a SKILL.md or MCP tool package on Celo.
    function attestSkillPackage(
        string calldata skillIdentifier,
        string calldata version,
        bytes32 contentHash,
        bytes32 reportHash,
        uint32 checksBitmap,
        uint8 score
    ) external returns (bytes32 skillIdHash) {
        if (score > 100) revert ScoreOutOfRange(score);
        if (contentHash == bytes32(0)) revert EmptyHash();

        skillIdHash = keccak256(bytes(skillIdentifier));
        if (skillIdHash == bytes32(0) || bytes(skillIdentifier).length == 0) revert EmptyHash();

        bool isCanonical = trustedAuditors[msg.sender];
        SkillAttestation memory record = SkillAttestation({
            auditor: msg.sender,
            contentHash: contentHash,
            reportHash: reportHash,
            checksBitmap: checksBitmap,
            score: score,
            attestedAt: uint64(block.timestamp),
            revoked: false,
            version: version
        });

        _skillAttestations[skillIdHash][msg.sender] = record;
        if (isCanonical) {
            _canonicalSkillAttestations[skillIdHash] = record;
        }

        unchecked {
            ++totalSkillAttestations;
        }

        emit SkillPackageAttested(
            skillIdHash,
            msg.sender,
            skillIdentifier,
            version,
            contentHash,
            reportHash,
            checksBitmap,
            score,
            isCanonical
        );
    }

    function revokeSkillAttestation(string calldata skillIdentifier, string calldata reason) external {
        bytes32 skillIdHash = keccak256(bytes(skillIdentifier));
        SkillAttestation storage att = _skillAttestations[skillIdHash][msg.sender];
        if (att.attestedAt == 0) revert AttestationNotFound();
        att.revoked = true;

        SkillAttestation storage canon = _canonicalSkillAttestations[skillIdHash];
        if (canon.auditor == msg.sender && canon.attestedAt > 0) {
            canon.revoked = true;
        }

        emit SkillAttestationRevoked(skillIdHash, msg.sender, reason);
    }

    // -------------------------------------------------------------------------
    // Runtime Counterparty & Supply-Chain Verification Views
    // -------------------------------------------------------------------------

    /// @notice Verifies a counterparty ERC-8004 agent in a single RPC call before x402 payment or MCP delegation.
    /// @dev Automatically detects post-audit ownership transfers and live tokenURI mutations (URI drift).
    function verifyCounterparty(
        uint256 agentId,
        uint8 minScore,
        uint32 requiredChecksMask,
        uint64 maxAgeSeconds,
        bool requireHumanProof
    ) external view returns (bool safe, uint8 reasonCode, AgentAttestation memory attestation) {
        attestation = _canonicalAgentAttestations[agentId];
        return _evaluateAgentAttestation(
            agentId,
            attestation,
            minScore,
            requiredChecksMask,
            maxAgeSeconds,
            requireHumanProof
        );
    }

    /// @notice Verifies a counterparty ERC-8004 agent against a specific chosen auditor address.
    function verifyCounterpartyByAuditor(
        uint256 agentId,
        address auditor,
        uint8 minScore,
        uint32 requiredChecksMask,
        uint64 maxAgeSeconds,
        bool requireHumanProof
    ) external view returns (bool safe, uint8 reasonCode, AgentAttestation memory attestation) {
        attestation = _agentAttestations[agentId][auditor];
        return _evaluateAgentAttestation(
            agentId,
            attestation,
            minScore,
            requiredChecksMask,
            maxAgeSeconds,
            requireHumanProof
        );
    }

    /// @notice Verifies that a SKILL.md or MCP package hash matches an unrevoked canonical attestation.
    function verifySkillPackage(
        string calldata skillIdentifier,
        bytes32 expectedContentHash,
        uint8 minScore,
        uint32 requiredChecksMask
    ) external view returns (bool valid, SkillAttestation memory attestation) {
        bytes32 skillIdHash = keccak256(bytes(skillIdentifier));
        attestation = _canonicalSkillAttestations[skillIdHash];
        if (attestation.attestedAt == 0 || attestation.revoked) {
            return (false, attestation);
        }
        if (expectedContentHash != bytes32(0) && attestation.contentHash != expectedContentHash) {
            return (false, attestation);
        }
        if (attestation.score < minScore) {
            return (false, attestation);
        }
        if ((attestation.checksBitmap & requiredChecksMask) != requiredChecksMask) {
            return (false, attestation);
        }
        return (true, attestation);
    }

    function getCanonicalAgentAttestation(uint256 agentId) external view returns (AgentAttestation memory) {
        return _canonicalAgentAttestations[agentId];
    }

    function getAgentAttestationByAuditor(uint256 agentId, address auditor) external view returns (AgentAttestation memory) {
        return _agentAttestations[agentId][auditor];
    }

    function getCanonicalSkillAttestation(string calldata skillIdentifier) external view returns (SkillAttestation memory) {
        return _canonicalSkillAttestations[keccak256(bytes(skillIdentifier))];
    }

    /// @notice Live helper inspecting an agent's current ERC-8004 owner, URI hash, Self Agent ID status, and Visa status.
    function inspectLiveAgentIdentity(uint256 agentId)
        external
        view
        returns (
            bool registered,
            address owner,
            bytes32 currentUriHash,
            bool humanBacked,
            bool hasAgentVisa
        )
    {
        (registered, owner, currentUriHash) = _readErc8004State(agentId);
        if (registered) {
            humanBacked = _hasBalance(selfAgentRegistry, owner);
            hasAgentVisa = _hasBalance(agentVisaRegistry, owner);
        }
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _attestSingleAgent(
        uint256 agentId,
        bytes32 manifestHash,
        bytes32 reportHash,
        uint32 checksBitmap,
        uint8 score
    ) internal returns (bytes32 liveUriHash, bool humanBacked) {
        if (score > 100) revert ScoreOutOfRange(score);
        if (manifestHash == bytes32(0)) revert EmptyHash();

        (bool registered, address currentOwner, bytes32 uriHash) = _readErc8004State(agentId);
        if (!registered) revert AgentNotRegistered(agentId);

        liveUriHash = uriHash;
        humanBacked = _hasBalance(selfAgentRegistry, currentOwner);
        bool hasVisa = _hasBalance(agentVisaRegistry, currentOwner);

        // Enforce truthfulness on on-chain verifiable bitmask flags
        uint32 normalizedBitmap = checksBitmap | CHECK_ERC8004_REGISTERED;
        if (humanBacked) {
            normalizedBitmap |= CHECK_SELF_HUMAN_BACKED;
        } else {
            normalizedBitmap &= ~CHECK_SELF_HUMAN_BACKED;
        }
        if (hasVisa) {
            normalizedBitmap |= CHECK_AGENT_VISA_HOLDER;
        } else {
            normalizedBitmap &= ~CHECK_AGENT_VISA_HOLDER;
        }

        bool isCanonical = trustedAuditors[msg.sender];
        AgentAttestation memory record = AgentAttestation({
            auditor: msg.sender,
            attestedOwner: currentOwner,
            uriHash: liveUriHash,
            manifestHash: manifestHash,
            reportHash: reportHash,
            checksBitmap: normalizedBitmap,
            score: score,
            attestedAt: uint64(block.timestamp),
            humanBackedAtAudit: humanBacked,
            hasVisaAtAudit: hasVisa,
            revoked: false
        });

        _agentAttestations[agentId][msg.sender] = record;
        if (isCanonical) {
            _canonicalAgentAttestations[agentId] = record;
        }

        unchecked {
            ++totalAgentAttestations;
        }

        emit AgentPreflightAttested(
            agentId,
            msg.sender,
            currentOwner,
            liveUriHash,
            manifestHash,
            reportHash,
            normalizedBitmap,
            score,
            humanBacked,
            isCanonical
        );
    }

    function _evaluateAgentAttestation(
        uint256 agentId,
        AgentAttestation memory att,
        uint8 minScore,
        uint32 requiredChecksMask,
        uint64 maxAgeSeconds,
        bool requireHumanProof
    ) internal view returns (bool safe, uint8 reasonCode, AgentAttestation memory) {
        if (att.attestedAt == 0) {
            return (false, REASON_NO_ATTESTATION, att);
        }
        if (att.revoked) {
            return (false, REASON_REVOKED, att);
        }

        (bool registered, address liveOwner, bytes32 liveUriHash) = _readErc8004State(agentId);
        if (!registered) {
            return (false, REASON_AGENT_NOT_REGISTERED, att);
        }
        if (liveOwner != att.attestedOwner) {
            return (false, REASON_OWNER_CHANGED, att);
        }
        if (liveUriHash != att.uriHash) {
            return (false, REASON_URI_DRIFT, att);
        }
        if (maxAgeSeconds > 0 && block.timestamp > uint256(att.attestedAt) + uint256(maxAgeSeconds)) {
            return (false, REASON_EXPIRED, att);
        }
        if (att.score < minScore) {
            return (false, REASON_SCORE_TOO_LOW, att);
        }
        if ((att.checksBitmap & requiredChecksMask) != requiredChecksMask) {
            return (false, REASON_MISSING_CHECKS, att);
        }
        if (requireHumanProof && !_hasBalance(selfAgentRegistry, liveOwner)) {
            return (false, REASON_MISSING_HUMAN_PROOF, att);
        }

        return (true, STATUS_OK, att);
    }

    function _readErc8004State(uint256 agentId)
        internal
        view
        returns (bool registered, address owner, bytes32 uriHash)
    {
        try IERC8004IdentityView(erc8004Registry).ownerOf(agentId) returns (address resolvedOwner) {
            if (resolvedOwner == address(0)) {
                return (false, address(0), bytes32(0));
            }
            owner = resolvedOwner;
            registered = true;
        } catch {
            return (false, address(0), bytes32(0));
        }

        try IERC8004IdentityView(erc8004Registry).tokenURI(agentId) returns (string memory uri) {
            uriHash = keccak256(bytes(uri));
        } catch {
            uriHash = bytes32(0);
        }
    }

    function _hasBalance(address registry, address account) internal view returns (bool) {
        if (registry == address(0) || account == address(0)) return false;
        try IERC8004IdentityView(registry).balanceOf(account) returns (uint256 bal) {
            return bal > 0;
        } catch {
            return false;
        }
    }
}
