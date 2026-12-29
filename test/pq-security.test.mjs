import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  checkPqPayloadBudget,
  decryptHybridHndl,
  detectPqCapabilities,
  encryptHybridHndl,
  evaluatePqReadiness,
  generateHybridSigningKeys,
  generateWotsKeyPair,
  signHybridMlDsaReceipt,
  signHybridWotsReceipt,
  signWots,
  verifyHybridMlDsaReceipt,
  verifyHybridWotsReceipt,
  verifyWots,
} from "../src/pq-security.mjs";
import { handleJsonRpcMessage } from "../src/mcp-server.mjs";

test("PQ capability detection reports WOTS+ support", () => {
  const caps = detectPqCapabilities();
  assert.equal(caps.wotsSha256, true);
  assert.equal(typeof caps.nativeMlKem768, "boolean");
  assert.equal(typeof caps.nativeMlDsa65, "boolean");
});

test("WOTS+-SHA256 round-trips and rejects 1-bit tamper", () => {
  const kp = generateWotsKeyPair();
  const msg = Buffer.from("celo-preflight-wots-test");
  const sig = signWots(msg, kp);
  assert.equal(verifyWots(msg, sig), true);

  const tamperedMsg = Buffer.from("celo-preflight-wots-tesT");
  assert.equal(verifyWots(tamperedMsg, sig), false);

  const sigBuf = Buffer.from(sig.signature, "base64");
  sigBuf[0] ^= 0x01;
  assert.equal(verifyWots(msg, { ...sig, signature: sigBuf.toString("base64") }), false);
});

test("Hybrid Ed25519+WOTS+-SHA256 receipt verifies and rejects tamper and downgrade", () => {
  const keys = generateHybridSigningKeys();
  const receipt = { agentId: 10370, chain: "celo-mainnet", amount: "100000" };
  const signed = signHybridWotsReceipt(receipt, keys.ed25519.privateKey, keys.wots);

  assert.equal(verifyHybridWotsReceipt(signed, keys.ed25519.publicKey, keys.wots.publicKey), true);

  const budget = checkPqPayloadBudget(signed, 8192);
  assert.equal(budget.withinBudget, true);
  assert.equal(budget.fitsHttpHeader, true);

  const badEd = structuredClone(signed);
  const edBuf = Buffer.from(badEd.signatures.ed25519, "base64");
  edBuf[0] ^= 0x01;
  badEd.signatures.ed25519 = edBuf.toString("base64");
  assert.equal(verifyHybridWotsReceipt(badEd, keys.ed25519.publicKey), false);

  const badPq = structuredClone(signed);
  const pqBuf = Buffer.from(badPq.signatures.wotsSha256, "base64");
  pqBuf[0] ^= 0x01;
  badPq.signatures.wotsSha256 = pqBuf.toString("base64");
  assert.equal(verifyHybridWotsReceipt(badPq, keys.ed25519.publicKey), false);

  assert.equal(verifyHybridWotsReceipt({ ...signed, sigAlg: "Ed25519" }, keys.ed25519.publicKey), false);
});

test("Native ML-KEM-768 and ML-DSA-65 hybrid patterns pass when supported by runtime", () => {
  const caps = detectPqCapabilities();
  assert.equal(caps.nativeMlKem768, true, "Node 24.7+ with OpenSSL 3.5+ native ML-KEM-768 is required");
  assert.equal(caps.nativeMlDsa65, true, "Node 24.7+ with OpenSSL 3.5+ native ML-DSA-65 is required");

  const rx = crypto.generateKeyPairSync("x25519");
  const rm = crypto.generateKeyPairSync("ml-kem-768");
  const plaintext = Buffer.from("hndl-protected-celo-archive");
  const enc = encryptHybridHndl(plaintext, rx.publicKey, rm.publicKey);
  assert.deepEqual(decryptHybridHndl(enc, rx.privateKey, rm.privateKey), plaintext);

  const badCt = structuredClone(enc);
  const ctBuf = Buffer.from(badCt.ciphertext, "base64");
  ctBuf[0] ^= 0x01;
  badCt.ciphertext = ctBuf.toString("base64");
  assert.throws(() => decryptHybridHndl(badCt, rx.privateKey, rm.privateKey));

  const downgraded = structuredClone(enc);
  downgraded.header.kemAlg = "X25519";
  assert.throws(() => decryptHybridHndl(downgraded, rx.privateKey, rm.privateKey));

  const keys = generateHybridSigningKeys();
  const signed = signHybridMlDsaReceipt({ agentId: 10370, score: 100 }, keys.ed25519.privateKey, keys.mlDsa65.privateKey);
  assert.equal(verifyHybridMlDsaReceipt(signed, keys.ed25519.publicKey, keys.mlDsa65.publicKey), true);

  const budget = checkPqPayloadBudget(signed, 8192);
  assert.equal(budget.withinBudget, true);
  assert.equal(budget.fitsCookie, false);

  const badPq = structuredClone(signed);
  const sigBuf = Buffer.from(badPq.signatures.mlDsa65, "base64");
  sigBuf[0] ^= 0x01;
  badPq.signatures.mlDsa65 = sigBuf.toString("base64");
  assert.equal(verifyHybridMlDsaReceipt(badPq, keys.ed25519.publicKey, keys.mlDsa65.publicKey), false);

  assert.equal(verifyHybridMlDsaReceipt({ ...signed, sigAlg: "Ed25519" }, keys.ed25519.publicKey, keys.mlDsa65.publicKey), false);
});

test("evaluatePqReadiness produces deterministic PASS, WARN, and FAIL verdicts", () => {
  const pass = evaluatePqReadiness({
    chain: "celo-mainnet",
    isSmartAccount: true,
    hasHybridReceipts: true,
    hasCbom: true,
    tlsHybridKex: true,
  });
  assert.equal(pass.pqReadiness, "PASS");
  assert.equal(pass.score, 100);

  const warn = evaluatePqReadiness({
    chain: "celo-mainnet",
    outboundTxCount: 0,
    hasHybridReceipts: false,
    hasCbom: true,
    tlsHybridKex: true,
  });
  assert.equal(warn.pqReadiness, "WARN");

  const fail = evaluatePqReadiness({
    chain: "celo-mainnet",
    outboundTxCount: 12,
    staticUpgradeAdmin: true,
    hardcodedEcrecoverOrBn254: true,
  });
  assert.equal(fail.pqReadiness, "FAIL");
  assert.ok(fail.findings.some((f) => f.code === "EXPOSED_CLASSICAL_PUBLIC_KEY"));
  assert.ok(fail.findings.some((f) => f.code === "STATIC_UPGRADE_ADMIN"));
});

test("cbom.json is valid CycloneDX 1.6 with no untracked weak algorithms", () => {
  const cbomPath = path.resolve(process.cwd(), "cbom.json");
  const cbom = JSON.parse(fs.readFileSync(cbomPath, "utf8"));
  assert.equal(cbom.bomFormat, "CycloneDX");
  assert.equal(cbom.specVersion, "1.6");
  assert.ok(Array.isArray(cbom.components) && cbom.components.length >= 5);

  const text = JSON.stringify(cbom);
  assert.equal(/SHA-1|MD5|RSA-1024|RSA-2048/i.test(text), false);
});

test("MCP tool audit_celo_pq_readiness returns structured readiness report", async () => {
  const res = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 99,
    method: "tools/call",
    params: {
      name: "audit_celo_pq_readiness",
      arguments: { outboundTxCount: 5, hasHybridReceipts: false },
    },
  });
  const payload = JSON.parse(res.result.content[0].text);
  assert.equal(payload.chain, "celo-mainnet");
  assert.equal(payload.pqReadiness, "FAIL");
});
