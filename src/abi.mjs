// Minimal zero-dependency Keccak-256 and Ethereum ABI encoder/decoder for Celo JSON-RPC calls.
// Allows @meshfront/celo-preflight to run with zero npm runtime dependencies.

const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

const ROTC = [
  1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14,
  27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44,
];

const PILN = [
  10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4,
  15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1,
];

const MASK64 = 0xffffffffffffffffn;

function rotl64(x, n) {
  const s = BigInt(n);
  return ((x << s) | (x >> (64n - s))) & MASK64;
}

function keccakF1600(st) {
  const bc = new BigUint64Array(5);
  for (let round = 0; round < 24; round++) {
    for (let i = 0; i < 5; i++) {
      bc[i] = st[i] ^ st[i + 5] ^ st[i + 10] ^ st[i + 15] ^ st[i + 20];
    }
    for (let i = 0; i < 5; i++) {
      const t = bc[(i + 4) % 5] ^ rotl64(bc[(i + 1) % 5], 1);
      for (let j = 0; j < 25; j += 5) st[j + i] ^= t;
    }
    let t = st[1];
    for (let i = 0; i < 24; i++) {
      const j = PILN[i];
      bc[0] = st[j];
      st[j] = rotl64(t, ROTC[i]);
      t = bc[0];
    }
    for (let j = 0; j < 25; j += 5) {
      for (let i = 0; i < 5; i++) bc[i] = st[j + i];
      for (let i = 0; i < 5; i++) st[j + i] ^= (~bc[(i + 1) % 5] & MASK64) & bc[(i + 2) % 5];
    }
    st[0] ^= RC[round];
  }
}

/**
 * Computes Ethereum Keccak-256 (0x01 padding, NOT NIST SHA3-256) and returns 0x-prefixed hex.
 */
export function keccak256(input) {
  const bytes = typeof input === "string" ? Buffer.from(input, "utf8") : Buffer.from(input);
  const rate = 136; // 1088 bits
  const st = new BigUint64Array(25);

  const rem = bytes.length % rate;
  const padLen = rate - rem;
  const padded = Buffer.alloc(bytes.length + padLen);
  bytes.copy(padded);
  padded[bytes.length] = 0x01;
  padded[padded.length - 1] |= 0x80;

  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      st[i] ^= padded.readBigUInt64LE(off + i * 8);
    }
    keccakF1600(st);
  }

  const out = Buffer.alloc(32);
  for (let i = 0; i < 4; i++) {
    out.writeBigUInt64LE(st[i], i * 8);
  }
  return "0x" + out.toString("hex");
}

export function functionSelector(signature) {
  return keccak256(signature).slice(0, 10);
}

export function encodeUint256(val) {
  return BigInt(val).toString(16).padStart(64, "0");
}

export function encodeAddress(addr) {
  const clean = addr.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(clean)) throw new Error(`Invalid address: ${addr}`);
  return clean.padStart(64, "0");
}

export function encodeBool(val) {
  return val ? "0".repeat(63) + "1" : "0".repeat(64);
}

export function encodeBytes32(hex) {
  const clean = hex.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(clean)) throw new Error(`Invalid bytes32: ${hex}`);
  return clean;
}

export function encodeStringData(str) {
  const buf = Buffer.from(str, "utf8");
  const lenWord = encodeUint256(buf.length);
  const padSize = Math.ceil(buf.length / 32) * 32;
  const padded = Buffer.alloc(padSize);
  buf.copy(padded);
  return lenWord + padded.toString("hex");
}

export function strip0x(hex) {
  return hex.startsWith("0x") ? hex.slice(2) : hex;
}

export function readWord(hexNoPrefix, wordIndex) {
  const start = wordIndex * 64;
  return hexNoPrefix.slice(start, start + 64);
}

export function decodeAddressWord(word) {
  return "0x" + word.slice(24, 64).toLowerCase();
}

export function decodeUintWord(word) {
  return BigInt("0x" + (word || "0"));
}

export function decodeBoolWord(word) {
  return decodeUintWord(word) !== 0n;
}

export function decodeStringResult(hexResult) {
  const data = strip0x(hexResult);
  if (data.length < 128) return "";
  const offsetBytes = Number(decodeUintWord(readWord(data, 0)));
  const lenWordIdx = offsetBytes / 32;
  const byteLen = Number(decodeUintWord(readWord(data, lenWordIdx)));
  const strStart = (lenWordIdx + 1) * 64;
  const strHex = data.slice(strStart, strStart + byteLen * 2);
  return Buffer.from(strHex, "hex").toString("utf8");
}

/**
 * Decodes CeloPreflightRegistry.verifyCounterparty(...) return tuple:
 * (bool safe, uint8 reasonCode, AgentAttestation attestation)
 */
export function decodeVerifyCounterpartyResult(hexResult) {
  const data = strip0x(hexResult);
  if (data.length < 64 * 13) throw new Error("Unexpected verifyCounterparty response length");
  const safe = decodeBoolWord(readWord(data, 0));
  const reasonCode = Number(decodeUintWord(readWord(data, 1)));
  // AgentAttestation is a static tuple of 11 words starting at word 2
  const attestation = decodeAgentAttestationWords(data, 2);
  return { safe, reasonCode, attestation };
}

export function decodeAgentAttestationWords(data, baseWord = 0) {
  return {
    auditor: decodeAddressWord(readWord(data, baseWord + 0)),
    attestedOwner: decodeAddressWord(readWord(data, baseWord + 1)),
    uriHash: "0x" + readWord(data, baseWord + 2),
    manifestHash: "0x" + readWord(data, baseWord + 3),
    reportHash: "0x" + readWord(data, baseWord + 4),
    checksBitmap: Number(decodeUintWord(readWord(data, baseWord + 5))),
    score: Number(decodeUintWord(readWord(data, baseWord + 6))),
    attestedAt: Number(decodeUintWord(readWord(data, baseWord + 7))),
    humanBackedAtAudit: decodeBoolWord(readWord(data, baseWord + 8)),
    hasVisaAtAudit: decodeBoolWord(readWord(data, baseWord + 9)),
    revoked: decodeBoolWord(readWord(data, baseWord + 10)),
  };
}

export function decodeInspectLiveAgentIdentityResult(hexResult) {
  const data = strip0x(hexResult);
  if (data.length < 64 * 5) throw new Error("Unexpected inspectLiveAgentIdentity response length");
  return {
    registered: decodeBoolWord(readWord(data, 0)),
    owner: decodeAddressWord(readWord(data, 1)),
    currentUriHash: "0x" + readWord(data, 2),
    humanBacked: decodeBoolWord(readWord(data, 3)),
    hasAgentVisa: decodeBoolWord(readWord(data, 4)),
  };
}
