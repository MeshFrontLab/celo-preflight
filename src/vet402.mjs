// Optional vet402 delivery-record lookup for probed x402 endpoints (zero extra dependencies).

const VET402_CHECK_URL = "https://vet402.com/api/v1/check";
const CELO_NETWORK = "eip155:42220";
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * @param {string} x402Url Probed HTTP URL that returned 402 Payment Required
 * @param {{ apiKey?: string, fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 * @returns {Promise<{ recommendation: "ALLOW" | "WARN" | "BLOCK" } | { recommendation: null } | { unavailable: true }>}
 */
export async function fetchVet402Check(x402Url, options = {}) {
  const apiKey = options.apiKey ?? process.env.VET402_API_KEY;
  if (!apiKey) {
    throw new Error("fetchVet402Check requires an API key");
  }
  const fetchImpl = options.fetchImpl;
  if (typeof fetchImpl !== "function") {
    throw new Error("fetchVet402Check requires a fetch implementation");
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const requestUrl = new URL(VET402_CHECK_URL);
  requestUrl.searchParams.set("url", x402Url);
  requestUrl.searchParams.set("network", CELO_NETWORK);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(requestUrl.toString(), {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { unavailable: true };
    }
    let json;
    try {
      json = await res.json();
    } catch {
      return { unavailable: true };
    }
    const rec = json?.recommendation;
    if (rec === "ALLOW" || rec === "WARN" || rec === "BLOCK") {
      return { recommendation: rec };
    }
    if (rec === null) {
      return { recommendation: null };
    }
    return { unavailable: true };
  } catch {
    return { unavailable: true };
  } finally {
    clearTimeout(timer);
  }
}

export function formatVet402ProbeLines(endpointProbes) {
  const rows = (endpointProbes?.results || []).filter((p) => p.vet402);
  return rows.map(({ url, vet402 }) => {
    const label = vet402.unavailable ? "lookup unavailable" : vet402.recommendation ?? "no record";
    return `  vet402:       ${label} | ${url}`;
  });
}

export { CELO_NETWORK, VET402_CHECK_URL, DEFAULT_TIMEOUT_MS };
