import { KNOWN_HUB_ROUTES } from "./constants.js";
import { extractClaim, extractClaimList, normalizeClaim } from "./normalize.js";

const DEFAULT_HUB = "https://ericsbrain.com";

export function hubConfig() {
  const url = String(process.env.HUB_URL || DEFAULT_HUB).replace(/\/$/, "");
  const key = String(process.env.HUB_API_KEY || "").trim();
  const fallback = String(process.env.HUB_FALLBACK_TO_MOCK || "1") !== "0";
  return { url, key, fallback, configured: Boolean(key) };
}

async function hubFetch(path, { method = "GET", body } = {}) {
  const { url, key } = hubConfig();
  if (!key) {
    const err = new Error("HUB_API_KEY is not set.");
    err.code = "no_key";
    throw err;
  }
  const headers = {
    Accept: "application/json",
    "X-Api-Key": key,
  };
  let payload;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${url}${path}`, {
    method,
    headers,
    body: payload,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  return { ok: res.ok, status: res.status, json, path, method };
}

export async function probeHub() {
  const { url, key, configured } = hubConfig();
  const results = [];
  for (const route of KNOWN_HUB_ROUTES) {
    const path = route.path.includes("{id}") ? route.path.replace("{id}", "PROBE") : route.path;
    try {
      if (!configured) {
        results.push({
          ...route,
          probedPath: path,
          http: null,
          note: "Skipped — no HUB_API_KEY in this process. Hub itself answers 401 Missing X-Api-Key without a header.",
        });
        continue;
      }
      const method = route.method === "GET" ? "GET" : "POST";
      const body = method === "POST" ? {} : undefined;
      const res = await hubFetch(path, { method, body });
      results.push({
        ...route,
        probedPath: path,
        http: res.status,
        hubError: res.json && res.json.error,
        hubMessage: res.json && res.json.message,
        note: res.ok
          ? "Reachable with the configured key."
          : "Key was sent. Body is whatever the hub returned — endpoint may still exist (the PHP front door 401s unknown /api/v1/* without a key).",
      });
    } catch (err) {
      results.push({
        ...route,
        probedPath: path,
        http: null,
        note: err.message,
      });
    }
  }
  return {
    hub: url,
    configured,
    probedAt: new Date().toISOString(),
    results,
    inventedEndpoints: [],
    neverCalled: [
      "Any TYM Pulse file/submit URL",
      "Any XCMG OEM file/submit URL",
      "GET /api/v1/activity (not a documented route — activity is derived from claim records)",
      "GET /api/v1/gates (not a documented route — gates are computed in this console)",
    ],
  };
}

export function createHubAdapter() {
  return {
    mode: "live",
    async list() {
      const res = await hubFetch("/api/v1/claims");
      if (!res.ok) {
        const err = new Error(res.json?.message || `Hub GET /api/v1/claims returned ${res.status}`);
        err.hub = res;
        throw err;
      }
      return extractClaimList(res.json).map((raw) => normalizeClaim(raw, { source: "hub" }));
    },
    async get(id) {
      const res = await hubFetch(`/api/v1/claims/${encodeURIComponent(id)}`);
      if (!res.ok) {
        const err = new Error(res.json?.message || `Hub GET /api/v1/claims/${id} returned ${res.status}`);
        err.hub = res;
        throw err;
      }
      const raw = extractClaim(res.json);
      return raw ? normalizeClaim(raw, { source: "hub" }) : null;
    },
    async saveCcc(id, ccc) {
      const res = await hubFetch(`/api/v1/claims/${encodeURIComponent(id)}/ccc`, {
        method: "POST",
        body: {
          complaint: ccc.complaint,
          cause: ccc.cause,
          correction: ccc.correction,
        },
      });
      if (!res.ok) {
        return {
          ok: false,
          error: "hub",
          message: res.json?.message || `Hub CCC save returned ${res.status}`,
          hub: res.json,
        };
      }
      const raw = extractClaim(res.json) || (await createHubAdapter().get(id));
      return { ok: true, claim: raw ? normalizeClaim(raw, { source: "hub" }) : null, message: "CCC saved on the hub." };
    },
    async saveStatus(id, status) {
      const res = await hubFetch(`/api/v1/claims/${encodeURIComponent(id)}/status`, {
        method: "POST",
        body: { status },
      });
      if (!res.ok) {
        return {
          ok: false,
          error: "hub",
          message: res.json?.message || `Hub status save returned ${res.status}`,
          hub: res.json,
        };
      }
      const raw = extractClaim(res.json);
      return {
        ok: true,
        claim: raw ? normalizeClaim(raw, { source: "hub" }) : null,
        message: `Hub status set to ${status}. OEM was not contacted by this console.`,
      };
    },
    async ingestPacket(packet) {
      const body = typeof packet === "string" ? { packet } : { packet };
      const res = await hubFetch("/api/v1/packets", { method: "POST", body });
      if (!res.ok) {
        return {
          ok: false,
          error: "hub",
          message: res.json?.message || `Hub packets returned ${res.status}`,
          hub: res.json,
        };
      }
      return res.json || { ok: true };
    },
  };
}
