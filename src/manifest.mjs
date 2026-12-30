// Decodes and validates ERC-8004 agentURI payloads (HTTPS, IPFS, data:base64, data:gzip+base64)
// and probes declared A2A / MCP / x402 endpoints with zero external dependencies.

import zlib from "node:zlib";
import { keccak256 } from "./abi.mjs";
import { fetchVet402Check } from "./vet402.mjs";

const PLACEHOLDER_REGEX = /(YOUR_USER|YOUR_REPO|example\.com|localhost|127\.0\.0\.1|TODO|REPLACE_ME)/i;
const IPFS_GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://cloudflare-ipfs.com/ipfs/",
  "https://dweb.link/ipfs/",
];

function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

export function hashCanonicalObject(obj) {
  return keccak256(canonicalJson(obj));
}

export function decodeDataUri(uri) {
  const commaIdx = uri.indexOf(",");
  if (commaIdx === -1) throw new Error("Malformed data URI: missing comma separator");
  const header = uri.slice(5, commaIdx).toLowerCase();
  const body = uri.slice(commaIdx + 1);
  const isBase64 = header.includes(";base64");
  const isGzip = header.includes("enc=gzip") || header.includes("+gzip");

  let buf;
  if (isBase64) {
    buf = Buffer.from(body, "base64");
  } else {
    buf = Buffer.from(decodeURIComponent(body), "utf8");
  }

  if (isGzip) {
    buf = zlib.gunzipSync(buf);
  }
  const text = buf.toString("utf8");
  return { rawText: text, json: JSON.parse(text), encoding: isGzip ? "data:gzip+base64" : isBase64 ? "data:base64" : "data:plain" };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000, fetchImpl = globalThis.fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveAgentUri(uri, options = {}) {
  const findings = [];
  if (!uri || !uri.trim()) {
    return {
      ok: false,
      scheme: "empty",
      findings: [{ severity: "error", code: "EMPTY_URI", message: "tokenURI is empty on-chain" }],
      manifest: null,
      rawText: "",
      manifestHash: "0x" + "0".repeat(64),
    };
  }

  const trimmed = uri.trim();

  // Detect common real-world malformed URL bugs observed on Celo Mainnet
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    let parsedUrl;
    try {
      parsedUrl = new URL(trimmed);
    } catch {
      return {
        ok: false,
        scheme: "invalid-url",
        findings: [{ severity: "error", code: "MALFORMED_URL", message: `tokenURI is not a valid URL: ${trimmed.slice(0, 120)}` }],
        manifest: null,
        rawText: "",
        manifestHash: "0x" + "0".repeat(64),
      };
    }

    if (parsedUrl.hostname.includes(",")) {
      findings.push({
        severity: "error",
        code: "COMMA_JOINED_HOST",
        message: `Hostname contains multiple comma-joined domains (${parsedUrl.hostname}), breaking standard HTTP clients.`,
      });
    }

    if (PLACEHOLDER_REGEX.test(trimmed)) {
      findings.push({
        severity: "error",
        code: "PLACEHOLDER_URI",
        message: `tokenURI contains an unreplaced template placeholder: ${trimmed}`,
      });
    }

    if (parsedUrl.protocol === "http:") {
      findings.push({
        severity: "warn",
        code: "INSECURE_HTTP",
        message: "tokenURI uses unencrypted http:// instead of https://",
      });
    }

    if (options.offline) {
      return {
        ok: findings.every((f) => f.severity !== "error"),
        scheme: parsedUrl.protocol.replace(":", ""),
        findings,
        manifest: null,
        rawText: "",
        manifestHash: keccak256(trimmed),
      };
    }

    try {
      const res = await fetchWithTimeout(trimmed, { headers: { accept: "application/json" } }, options.timeoutMs || 8000);
      if (!res.ok) {
        findings.push({ severity: "error", code: "URI_HTTP_ERROR", message: `Fetching tokenURI returned HTTP ${res.status}` });
        return { ok: false, scheme: "https", findings, manifest: null, rawText: "", manifestHash: keccak256(trimmed) };
      }
      const rawText = await res.text();
      const manifest = JSON.parse(rawText);
      return {
        ok: true,
        scheme: "https",
        findings,
        manifest,
        rawText,
        manifestHash: hashCanonicalObject(manifest),
      };
    } catch (err) {
      findings.push({ severity: "error", code: "URI_FETCH_FAILED", message: `Failed to fetch/parse tokenURI: ${err.message}` });
      return { ok: false, scheme: "https", findings, manifest: null, rawText: "", manifestHash: keccak256(trimmed) };
    }
  }

  if (trimmed.startsWith("data:")) {
    try {
      const decoded = decodeDataUri(trimmed);
      return {
        ok: true,
        scheme: decoded.encoding,
        findings,
        manifest: decoded.json,
        rawText: decoded.rawText,
        manifestHash: hashCanonicalObject(decoded.json),
      };
    } catch (err) {
      findings.push({ severity: "error", code: "DATA_URI_DECODE_ERROR", message: `Failed to decode data URI: ${err.message}` });
      return { ok: false, scheme: "data", findings, manifest: null, rawText: "", manifestHash: keccak256(trimmed) };
    }
  }

  if (trimmed.startsWith("ipfs://")) {
    const cidPath = trimmed.slice("ipfs://".length);
    if (options.offline) {
      return { ok: true, scheme: "ipfs", findings, manifest: null, rawText: "", manifestHash: keccak256(trimmed) };
    }
    let lastErr = "unknown error";
    for (const gw of IPFS_GATEWAYS) {
      try {
        const res = await fetchWithTimeout(gw + cidPath, { headers: { accept: "application/json" } }, options.timeoutMs || 8000);
        if (res.ok) {
          const rawText = await res.text();
          const manifest = JSON.parse(rawText);
          return { ok: true, scheme: "ipfs", findings, manifest, rawText, manifestHash: hashCanonicalObject(manifest) };
        }
        lastErr = `HTTP ${res.status}`;
      } catch (err) {
        lastErr = err.message;
      }
    }
    findings.push({ severity: "error", code: "IPFS_FETCH_FAILED", message: `Unable to resolve IPFS URI across gateways: ${lastErr}` });
    return { ok: false, scheme: "ipfs", findings, manifest: null, rawText: "", manifestHash: keccak256(trimmed) };
  }

  findings.push({ severity: "error", code: "UNSUPPORTED_URI_SCHEME", message: `Unsupported tokenURI scheme: ${trimmed.slice(0, 48)}` });
  return { ok: false, scheme: "unknown", findings, manifest: null, rawText: "", manifestHash: keccak256(trimmed) };
}

export function validateErc8004Manifest(manifest, expectedAgentId, expectedChainId = 42220) {
  const findings = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, findings: [{ severity: "error", code: "INVALID_JSON_OBJECT", message: "Manifest is not a JSON object" }], endpoints: [], x402Declared: false };
  }

  const typeField = manifest.type || "";
  if (typeof typeField !== "string" || !typeField.includes("eip-8004")) {
    findings.push({
      severity: "warn",
      code: "NON_STANDARD_TYPE",
      message: `Manifest 'type' field should reference EIP-8004 registration-v1 (found: ${String(typeField || "(missing)")})`,
    });
  }

  if (!manifest.name || typeof manifest.name !== "string" || !manifest.name.trim()) {
    findings.push({ severity: "error", code: "MISSING_NAME", message: "Manifest missing required string field 'name'" });
  }
  if (!manifest.description || typeof manifest.description !== "string" || manifest.description.trim().length < 10) {
    findings.push({ severity: "warn", code: "WEAK_DESCRIPTION", message: "Manifest description is missing or overly short" });
  }

  // Extract service endpoints (supports both EIP-8004 'services' array and legacy 'endpoints' map)
  const endpoints = [];
  if (Array.isArray(manifest.services)) {
    for (const svc of manifest.services) {
      if (svc && typeof svc.endpoint === "string" && svc.endpoint.startsWith("http")) {
        endpoints.push({ name: svc.name || "service", url: svc.endpoint, version: svc.version || null });
      }
    }
  }
  if (manifest.endpoints && typeof manifest.endpoints === "object" && !Array.isArray(manifest.endpoints)) {
    for (const [k, v] of Object.entries(manifest.endpoints)) {
      if (typeof v === "string" && v.startsWith("http")) {
        if (!endpoints.some((e) => e.url === v)) {
          endpoints.push({ name: k, url: v, version: null });
        }
      }
    }
  }
  if (typeof manifest.url === "string" && manifest.url.startsWith("http")) {
    if (!endpoints.some((e) => e.url === manifest.url)) {
      endpoints.push({ name: "url", url: manifest.url, version: null });
    }
  }

  for (const ep of endpoints) {
    if (PLACEHOLDER_REGEX.test(ep.url)) {
      findings.push({ severity: "error", code: "PLACEHOLDER_ENDPOINT", message: `Service endpoint '${ep.name}' uses placeholder URL: ${ep.url}` });
    }
  }

  // Verify registrations linkage if present
  if (Array.isArray(manifest.registrations) && expectedAgentId !== undefined) {
    const match = manifest.registrations.find(
      (r) =>
        r &&
        (r.agentId === Number(expectedAgentId) || String(r.agentId) === String(expectedAgentId)) &&
        typeof r.agentRegistry === "string" &&
        r.agentRegistry.includes(`eip155:${expectedChainId}:`)
    );
    if (!match) {
      const hasNullId = manifest.registrations.some((r) => r && r.agentId === null);
      findings.push({
        severity: "warn",
        code: hasNullId ? "NULL_REGISTRATION_AGENT_ID" : "UNLINKED_REGISTRATION_ID",
        message: hasNullId
          ? "Manifest registrations[] contains agentId: null (builder forgot to backfill minted agentId)."
          : `Manifest registrations[] does not explicitly link agentId ${expectedAgentId} on eip155:${expectedChainId}.`,
      });
    }
  }

  const x402Declared = Boolean(
    manifest.x402Support ||
      manifest.x402_supported ||
      (manifest.x402 && manifest.x402.supported) ||
      endpoints.some((e) => e.name.toLowerCase() === "x402")
  );

  const valid = findings.every((f) => f.severity !== "error");
  return { valid, findings, endpoints, x402Declared };
}

export async function probeEndpoints(endpoints, options = {}) {
  const results = [];
  let reachableCount = 0;
  let x402Verified = false;
  const maxProbes = Math.min(endpoints.length, options.maxProbes || 4);
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  for (let i = 0; i < maxProbes; i++) {
    const ep = endpoints[i];
    if (PLACEHOLDER_REGEX.test(ep.url)) {
      results.push({ ...ep, ok: false, status: 0, x402Header: false, error: "Placeholder URL skipped" });
      continue;
    }
    try {
      const res = await fetchWithTimeout(ep.url, { method: "GET", redirect: "follow" }, options.timeoutMs || 6000, fetchImpl);
      const paymentRequiredHeader =
        res.headers.get("payment-required") ||
        res.headers.get("x-payment-required") ||
        res.headers.get("www-authenticate") ||
        "";
      const is402 = res.status === 402;
      const isLive = (res.status >= 200 && res.status < 400) || is402 || res.status === 405;
      if (isLive) reachableCount++;
      if (is402 && (paymentRequiredHeader.length > 0 || (res.headers.get("content-type") || "").includes("json"))) {
        x402Verified = true;
      }
      const row = {
        ...ep,
        ok: isLive,
        status: res.status,
        x402Header: is402,
        error: isLive ? null : `HTTP ${res.status}`,
      };
      if (is402 && options.vet402ApiKey) {
        row.vet402 = await fetchVet402Check(ep.url, {
          apiKey: options.vet402ApiKey,
          fetchImpl,
          timeoutMs: options.vet402TimeoutMs,
        });
      }
      results.push(row);
    } catch (err) {
      results.push({ ...ep, ok: false, status: 0, x402Header: false, error: err.message });
    }
  }

  return {
    probed: results.length,
    reachableCount,
    allReachable: results.length > 0 && reachableCount === results.length,
    anyReachable: reachableCount > 0,
    x402Verified,
    results,
  };
}
