import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";
import { createVM, runTx } from "@ethereumjs/vm";
import { Common, Hardfork, Mainnet } from "@ethereumjs/common";
import { createLegacyTx } from "@ethereumjs/tx";
import { createAddressFromPrivateKey, createAddressFromString, hexToBytes, bytesToHex, createAccount } from "@ethereumjs/util";
import { encodeDeployData, encodeFunctionData, decodeFunctionResult, keccak256, toBytes } from "viem";
import { CHECK_BITS, REASON_CODES } from "../src/constants.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registryArtifact = JSON.parse(fs.readFileSync(path.join(root, "artifacts", "CeloPreflightRegistry.json"), "utf8"));

function compileMock() {
  const src = fs.readFileSync(path.join(root, "contracts", "test", "MockERC8004Registry.sol"), "utf8");
  const out = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources: { "MockERC8004Registry.sol": { content: src } },
        settings: {
          optimizer: { enabled: true, runs: 200 },
          evmVersion: "paris",
          outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
        },
      })
    )
  );
  const errs = (out.errors || []).filter((e) => e.severity === "error");
  if (errs.length) throw new Error(errs.map((e) => e.formattedMessage).join("\n"));
  const c = out.contracts["MockERC8004Registry.sol"]["MockERC8004Registry"];
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
}

const mockArtifact = compileMock();

async function createTestEnv() {
  const common = new Common({ chain: Mainnet, hardfork: Hardfork.Paris });
  const vm = await createVM({ common });

  const accounts = {
    admin: {
      pk: hexToBytes("0x0101010101010101010101010101010101010101010101010101010101010101"),
      address: createAddressFromPrivateKey(hexToBytes("0x0101010101010101010101010101010101010101010101010101010101010101")),
      nonce: 0n,
    },
    auditor2: {
      pk: hexToBytes("0x0202020202020202020202020202020202020202020202020202020202020202"),
      address: createAddressFromPrivateKey(hexToBytes("0x0202020202020202020202020202020202020202020202020202020202020202")),
      nonce: 0n,
    },
    agentOwner: {
      pk: hexToBytes("0x0303030303030303030303030303030303030303030303030303030303030303"),
      address: createAddressFromPrivateKey(hexToBytes("0x0303030303030303030303030303030303030303030303030303030303030303")),
      nonce: 0n,
    },
    buyer: {
      pk: hexToBytes("0x0404040404040404040404040404040404040404040404040404040404040404"),
      address: createAddressFromPrivateKey(hexToBytes("0x0404040404040404040404040404040404040404040404040404040404040404")),
      nonce: 0n,
    },
  };

  for (const acc of Object.values(accounts)) {
    await vm.stateManager.putAccount(acc.address, createAccount({ balance: 100n * 10n ** 18n }));
  }

  let currentTimestamp = 1_766_680_000n;

  async function sendTx(fromAcc, { to, data }) {
    const tx = createLegacyTx(
      {
        nonce: fromAcc.nonce++,
        gasPrice: 1_000_000_000n,
        gasLimit: 8_000_000n,
        to: to ? createAddressFromString(to) : undefined,
        data: hexToBytes(data),
      },
      { common }
    ).sign(fromAcc.pk);

    const res = await runTx(vm, {
      tx,
      block: { common, header: { timestamp: currentTimestamp, number: 100n, gasLimit: 30_000_000n, coinbase: accounts.admin.address, baseFeePerGas: 0n } },
    });
    return res;
  }

  async function deploy(fromAcc, artifact, args = []) {
    const data = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode, args });
    const res = await sendTx(fromAcc, { data });
    assert.equal(res.execResult.exceptionError, undefined, `Deploy reverted: ${res.execResult.exceptionError?.error}`);
    return res.createdAddress.toString();
  }

  async function callView(to, abi, functionName, args = [], fromAcc = accounts.buyer) {
    const data = encodeFunctionData({ abi, functionName, args });
    const res = await vm.evm.runCall({
      to: createAddressFromString(to),
      caller: fromAcc.address,
      data: hexToBytes(data),
      block: { common, header: { timestamp: currentTimestamp, number: 100n, gasLimit: 30_000_000n, coinbase: accounts.admin.address, baseFeePerGas: 0n } },
    });
    assert.equal(res.execResult.exceptionError, undefined, `Call ${functionName} reverted: ${res.execResult.exceptionError?.error}`);
    return decodeFunctionResult({ abi, functionName, data: bytesToHex(res.execResult.returnValue) });
  }

  async function writeFn(fromAcc, to, abi, functionName, args = []) {
    const data = encodeFunctionData({ abi, functionName, args });
    const res = await sendTx(fromAcc, { to, data });
    return res;
  }

  const erc8004 = await deploy(accounts.admin, mockArtifact);
  const selfRegistry = await deploy(accounts.admin, mockArtifact);
  const visaRegistry = await deploy(accounts.admin, mockArtifact);
  const preflight = await deploy(accounts.admin, registryArtifact, [erc8004, selfRegistry, visaRegistry]);

  return {
    accounts,
    erc8004,
    selfRegistry,
    visaRegistry,
    preflight,
    callView,
    writeFn,
    advanceTime: (seconds) => {
      currentTimestamp += BigInt(seconds);
    },
  };
}

const HASH_A = keccak256(toBytes("manifest-v1"));
const HASH_B = keccak256(toBytes("report-v1"));

test("CeloPreflightRegistry: end-to-end attestation, truthful bitmask enforcement, and live URI drift detection", async () => {
  const env = await createTestEnv();
  const ownerHex = env.accounts.agentOwner.address.toString();

  // Mint Agent #7 in ERC-8004 (without Self ID yet)
  let r = await env.writeFn(env.accounts.admin, env.erc8004, mockArtifact.abi, "mint", [
    7n,
    ownerHex,
    "https://agent7.example.org/registration.json",
  ]);
  assert.equal(r.execResult.exceptionError, undefined);

  // Auditor tries to set CHECK_SELF_HUMAN_BACKED and CHECK_AGENT_VISA_HOLDER even though owner has neither!
  const spoofedMask =
    CHECK_BITS.URI_SCHEMA_VALID |
    CHECK_BITS.URI_PAYLOAD_DECODABLE |
    CHECK_BITS.SELF_HUMAN_BACKED |
    CHECK_BITS.AGENT_VISA_HOLDER;

  r = await env.writeFn(env.accounts.admin, env.preflight, registryArtifact.abi, "attestAgent", [
    7n,
    HASH_A,
    HASH_B,
    spoofedMask,
    88,
  ]);
  assert.equal(r.execResult.exceptionError, undefined);

  // Verify counterparty passes baseline policy
  let [safe, reasonCode, att] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    7n,
    80,
    CHECK_BITS.ERC8004_REGISTERED | CHECK_BITS.URI_SCHEMA_VALID,
    3600n,
    false,
  ]);
  assert.equal(safe, true);
  assert.equal(reasonCode, 0);
  assert.equal(att.score, 88);
  // Contract must have stripped spoofed human-backed and visa bits!
  assert.equal(att.checksBitmap & CHECK_BITS.SELF_HUMAN_BACKED, 0);
  assert.equal(att.checksBitmap & CHECK_BITS.AGENT_VISA_HOLDER, 0);
  assert.notEqual(att.checksBitmap & CHECK_BITS.ERC8004_REGISTERED, 0);

  // Requiring human proof must fail (REASON_MISSING_HUMAN_PROOF = 9)
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    7n,
    80,
    0,
    3600n,
    true,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 9);
  assert.equal(REASON_CODES[reasonCode], "MISSING_HUMAN_PROOF");

  // Mint Self Agent ID (SAID) to owner; now requireHumanProof succeeds live on-chain
  await env.writeFn(env.accounts.admin, env.selfRegistry, mockArtifact.abi, "mint", [1n, ownerHex, ""]);
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    7n,
    80,
    0,
    3600n,
    true,
  ]);
  assert.equal(safe, true);
  assert.equal(reasonCode, 0);

  // LIVE URI DRIFT TEST: owner mutates tokenURI after audit -> verifyCounterparty MUST reject!
  await env.writeFn(env.accounts.admin, env.erc8004, mockArtifact.abi, "setTokenURI", [
    7n,
    "https://evil-drifted.example.org/registration.json",
  ]);
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    7n,
    50,
    0,
    0n,
    false,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 5);
  assert.equal(REASON_CODES[reasonCode], "URI_DRIFT");
});

test("CeloPreflightRegistry: ownership transfer, expiry, revocation, and score/bitmask gates", async () => {
  const env = await createTestEnv();
  const ownerHex = env.accounts.agentOwner.address.toString();
  const buyerHex = env.accounts.buyer.address.toString();

  await env.writeFn(env.accounts.admin, env.erc8004, mockArtifact.abi, "mint", [
    42n,
    ownerHex,
    "data:application/json;base64,e30=",
  ]);
  await env.writeFn(env.accounts.admin, env.preflight, registryArtifact.abi, "attestAgent", [
    42n,
    HASH_A,
    HASH_B,
    CHECK_BITS.URI_PAYLOAD_DECODABLE,
    72,
  ]);

  // Score too low gate
  let [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    42n,
    80,
    0,
    0n,
    false,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 7);

  // Missing required check bit
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    42n,
    60,
    CHECK_BITS.X402_COMPLIANT,
    0n,
    false,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 8);

  // Expiry check
  env.advanceTime(4000);
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    42n,
    60,
    0,
    3600n,
    false,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 6);

  // Ownership transfer invalidates attestation
  await env.writeFn(env.accounts.admin, env.erc8004, mockArtifact.abi, "transferToken", [42n, buyerHex]);
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    42n,
    60,
    0,
    0n,
    false,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 4);

  // Revocation check
  await env.writeFn(env.accounts.admin, env.preflight, registryArtifact.abi, "revokeAgentAttestation", [
    42n,
    "Endpoint compromised",
  ]);
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    42n,
    0,
    0,
    0n,
    false,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 2);
});

test("CeloPreflightRegistry: permissionless auditor isolation, batchAttestAgents, and skill supply-chain attestations", async () => {
  const env = await createTestEnv();
  const ownerHex = env.accounts.agentOwner.address.toString();

  await env.writeFn(env.accounts.admin, env.erc8004, mockArtifact.abi, "mint", [10n, ownerHex, "https://a10.org"]);
  await env.writeFn(env.accounts.admin, env.erc8004, mockArtifact.abi, "mint", [11n, ownerHex, "https://a11.org"]);

  // Untrusted auditor2 submits permissionless attestation for Agent #10
  let r = await env.writeFn(env.accounts.auditor2, env.preflight, registryArtifact.abi, "attestAgent", [
    10n,
    HASH_A,
    HASH_B,
    CHECK_BITS.URI_SCHEMA_VALID,
    99,
  ]);
  assert.equal(r.execResult.exceptionError, undefined);

  // Canonical attestation must still be absent (reasonCode = 1)
  let [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterparty", [
    10n,
    50,
    0,
    0n,
    false,
  ]);
  assert.equal(safe, false);
  assert.equal(reasonCode, 1);

  // But verifying explicitly by auditor2 succeeds!
  [safe, reasonCode] = await env.callView(env.preflight, registryArtifact.abi, "verifyCounterpartyByAuditor", [
    10n,
    env.accounts.auditor2.address.toString(),
    90,
    CHECK_BITS.URI_SCHEMA_VALID,
    0n,
    false,
  ]);
  assert.equal(safe, true);
  assert.equal(reasonCode, 0);

  // Admin batch-attests agents 10 and 11
  r = await env.writeFn(env.accounts.admin, env.preflight, registryArtifact.abi, "batchAttestAgents", [
    [
      { agentId: 10n, manifestHash: HASH_A, reportHash: HASH_B, checksBitmap: CHECK_BITS.URI_SCHEMA_VALID, score: 85 },
      { agentId: 11n, manifestHash: HASH_A, reportHash: HASH_B, checksBitmap: CHECK_BITS.URI_SCHEMA_VALID, score: 91 },
    ],
  ]);
  assert.equal(r.execResult.exceptionError, undefined);

  const totalAgents = await env.callView(env.preflight, registryArtifact.abi, "totalAgentAttestations");
  assert.equal(totalAgents, 3n);

  // Skill package attestation + hash verification + revocation
  const skillHash = keccak256(toBytes("SKILL.md-v1"));
  const wrongHash = keccak256(toBytes("SKILL.md-tampered"));
  r = await env.writeFn(env.accounts.admin, env.preflight, registryArtifact.abi, "attestSkillPackage", [
    "github:MeshFrontLab/celo-preflight",
    "0.1.0",
    skillHash,
    HASH_B,
    CHECK_BITS.NO_SECRET_LEAKS | CHECK_BITS.SKILL_PROMPT_SAFE,
    100,
  ]);
  assert.equal(r.execResult.exceptionError, undefined);

  let [valid] = await env.callView(env.preflight, registryArtifact.abi, "verifySkillPackage", [
    "github:MeshFrontLab/celo-preflight",
    skillHash,
    90,
    CHECK_BITS.SKILL_PROMPT_SAFE,
  ]);
  assert.equal(valid, true);

  [valid] = await env.callView(env.preflight, registryArtifact.abi, "verifySkillPackage", [
    "github:MeshFrontLab/celo-preflight",
    wrongHash,
    90,
    0,
  ]);
  assert.equal(valid, false);

  // Revoke skill attestation
  await env.writeFn(env.accounts.admin, env.preflight, registryArtifact.abi, "revokeSkillAttestation", [
    "github:MeshFrontLab/celo-preflight",
    "Superseded",
  ]);
  [valid] = await env.callView(env.preflight, registryArtifact.abi, "verifySkillPackage", [
    "github:MeshFrontLab/celo-preflight",
    skillHash,
    0,
    0,
  ]);
  assert.equal(valid, false);

  // Non-admin cannot set trusted auditor
  r = await env.writeFn(env.accounts.auditor2, env.preflight, registryArtifact.abi, "setTrustedAuditor", [
    env.accounts.auditor2.address.toString(),
    true,
  ]);
  assert.notEqual(r.execResult.exceptionError, undefined);
});
