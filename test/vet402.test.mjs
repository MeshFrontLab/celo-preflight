import test from "node:test";
import assert from "node:assert/strict";
import { fetchVet402Check, CELO_NETWORK, VET402_CHECK_URL, formatVet402ProbeLines } from "../src/vet402.mjs";
import { probeEndpoints } from "../src/manifest.mjs";
import { auditAgentOnChain } from "../src/index.mjs";
import { handleJsonRpcMessage } from "../src/mcp-server.mjs";

delete process.env.VET402_API_KEY; // a key in the developer environment must not change these tests

const SECRET = "vet402_test_secret_key_do_not_log";
const X402_EP = "https://pay.example.org/resource?x=1&y=2";

function jsonResponse(body, status = 200) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers({ "content-type": "application/json" }),
    async json() {
      return typeof body === "string" ? JSON.parse(body) : body;
    },
    async text() {
      return JSON.stringify(body);
    },
  };
}

function probe402Response() {
  return {
    status: 402,
    headers: new Headers({ "content-type": "application/json", "payment-required": "x402" }),
  };
}

test("probeEndpoints with no API key never calls vet402.com", async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls++;
    if (String(url).startsWith(VET402_CHECK_URL)) {
      throw new Error("vet402 should not be called without an API key");
    }
    return probe402Response();
  };
  const out = await probeEndpoints([{ name: "x402", url: X402_EP }], { fetchImpl, vet402ApiKey: "" });
  assert.equal(calls, 1);
  assert.equal(out.results[0].vet402, undefined);
});

test("fetchVet402Check maps ALLOW, WARN, BLOCK, and null recommendation", async () => {
  for (const recommendation of ["ALLOW", "WARN", "BLOCK", null]) {
    const fetchImpl = async () => jsonResponse({ recommendation });
    const result = await fetchVet402Check(X402_EP, { apiKey: SECRET, fetchImpl });
    assert.deepEqual(result, { recommendation });
  }
});

test("fetchVet402Check marks timeout and HTTP errors as unavailable", async () => {
  const slow = async (_url, init) =>
    new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(new Error("aborted")));
    });
  const timeoutResult = await fetchVet402Check(X402_EP, { apiKey: SECRET, fetchImpl: slow, timeoutMs: 20 });
  assert.deepEqual(timeoutResult, { unavailable: true });

  const unauthorized = async () => jsonResponse({ error: "unauthorized" }, 401);
  assert.deepEqual(await fetchVet402Check(X402_EP, { apiKey: SECRET, fetchImpl: unauthorized }), { unavailable: true });

  const broken = async () => ({
    status: 200,
    ok: true,
    async json() {
      throw new Error("bad json");
    },
    async text() {
      return "not-json";
    },
  });
  assert.deepEqual(await fetchVet402Check(X402_EP, { apiKey: SECRET, fetchImpl: broken }), { unavailable: true });
});

test("fetchVet402Check encodes URL query params and always sends Celo network", async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return jsonResponse({ recommendation: null });
  };
  await fetchVet402Check(X402_EP, { apiKey: SECRET, fetchImpl });
  const parsed = new URL(seen.url);
  assert.equal(parsed.origin + parsed.pathname, VET402_CHECK_URL);
  assert.equal(parsed.searchParams.get("network"), CELO_NETWORK);
  assert.equal(parsed.searchParams.get("url"), X402_EP);
  assert.equal(seen.init.headers.Authorization, `Bearer ${SECRET}`);
});

test("API key is not reflected in vet402 probe JSON output", async () => {
  const fetchImpl = async (url) => {
    if (String(url).startsWith(VET402_CHECK_URL)) {
      return jsonResponse({ recommendation: "ALLOW" });
    }
    return probe402Response();
  };
  const out = await probeEndpoints([{ name: "x402", url: X402_EP }], {
    fetchImpl,
    vet402ApiKey: SECRET,
  });
  const serialized = JSON.stringify(out);
  assert.ok(!serialized.includes(SECRET));
  assert.deepEqual(out.results[0].vet402, { recommendation: "ALLOW" });
});

test("probeEndpoints calls vet402 once per endpoint that returned 402", async () => {
  let vet402Calls = 0;
  const fetchImpl = async (url) => {
    if (String(url).startsWith(VET402_CHECK_URL)) {
      vet402Calls++;
      return jsonResponse({ recommendation: "WARN" });
    }
    if (String(url).includes("402-only")) return probe402Response();
    return { status: 200, ok: true, headers: new Headers() };
  };
  const out = await probeEndpoints(
    [
      { name: "x402-a", url: "https://402-only.example/a" },
      { name: "mcp", url: "https://ok.example/b" },
      { name: "x402-b", url: "https://402-only.example/c" },
    ],
    { fetchImpl, vet402ApiKey: SECRET, maxProbes: 3 }
  );
  assert.equal(vet402Calls, 2);
  assert.deepEqual(out.results[0].vet402, { recommendation: "WARN" });
  assert.equal(out.results[1].vet402, undefined);
  assert.deepEqual(out.results[2].vet402, { recommendation: "WARN" });
});

test("formatVet402ProbeLines prints nothing without vet402 lookups", () => {
  assert.deepEqual(formatVet402ProbeLines(null), []);
  assert.deepEqual(formatVet402ProbeLines({ results: [{ url: X402_EP, status: 200 }] }), []);
});

test("formatVet402ProbeLines prints one line per looked up URL", () => {
  const lines = formatVet402ProbeLines({
    results: [
      { url: "https://a.example/x", status: 402, vet402: { recommendation: null } },
      { url: "https://a.example/y", status: 402, vet402: { recommendation: "WARN" } },
      { url: "https://a.example/z", status: 402, vet402: { unavailable: true } },
    ],
  });
  assert.deepEqual(lines, [
    "  vet402:       no record | https://a.example/x",
    "  vet402:       WARN | https://a.example/y",
    "  vet402:       lookup unavailable | https://a.example/z",
  ]);
});

function rpcAwareFetch(baseFetch, onProbe) {
  return async (url, init) => {
    const u = String(url);
    if (u.startsWith(VET402_CHECK_URL)) {
      return jsonResponse({ recommendation: "ALLOW" });
    }
  const isJsonRpc =
      init?.method === "POST" &&
      (u.includes("forno.celo") || u.includes("/rpc") || (init?.body && String(init.body).includes("jsonrpc")));
    if (isJsonRpc) return baseFetch(url, init);
    onProbe(u);
    return probe402Response();
  };
}

test("auditAgentOnChain CLI agent path runs endpoint probes through fetchImpl", async () => {
  const probeUrls = [];
  const fetchImpl = rpcAwareFetch(globalThis.fetch, (u) => probeUrls.push(u));
  const report = await auditAgentOnChain(1, { fetchImpl, maxProbes: 1 });
  assert.ok(report.endpointProbes, "expected endpoint probes");
  assert.equal(probeUrls.length, 1);
  assert.equal(report.endpointProbes.results[0].vet402, undefined);
});

test("audit_celo_agent MCP path runs endpoint probes through fetchImpl with vet402", async () => {
  const probeUrls = [];
  const fetchImpl = rpcAwareFetch(globalThis.fetch, (u) => probeUrls.push(u));
  const callRes = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 99,
    method: "tools/call",
    params: {
      name: "audit_celo_agent",
      arguments: { agentId: 1, fetchImpl, vet402ApiKey: SECRET, maxProbes: 1 },
    },
  });
  assert.equal(callRes.result.isError, false);
  const report = JSON.parse(callRes.result.content[0].text);
  assert.equal(probeUrls.length, 1);
  assert.deepEqual(report.endpointProbes.results[0].vet402, { recommendation: "ALLOW" });
});

test("fetchVet402Check always appends network=eip155:42220", async () => {
  let seenUrl;
  const fetchImpl = async (url) => {
    seenUrl = String(url);
    return jsonResponse({ recommendation: null });
  };
  await fetchVet402Check(X402_EP, { apiKey: SECRET, fetchImpl });
  assert.equal(new URL(seenUrl).searchParams.get("network"), CELO_NETWORK);
});
test("CLI report path never contains the API key", async () => {
  const report = await probeEndpoints([{ name: "x402", url: X402_EP }], {
    vet402ApiKey: SECRET,
    fetchImpl: async (url) =>
      String(url).startsWith(VET402_CHECK_URL)
        ? jsonResponse({ recommendation: "ALLOW" })
        : { ...jsonResponse({}, 402), headers: new Headers() },
  });
  const lines = formatVet402ProbeLines(report);
  assert.deepEqual(lines, [`  vet402:       ALLOW | ${X402_EP}`]);
  assert.ok(!lines.join("").includes(SECRET));
});
