import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { CLOCK_TZ, FORBIDDEN_ACTIONS, GATE_A, LOCATIONS, OEMS } from "./constants.js";
import { resolveLocalDoc, sendLocalFile } from "./docs-proxy.js";
import { applyQueueFilters } from "./gates.js";
import { hubConfig, probeHub } from "./hub.js";
import { createStore } from "./store.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const envFile = join(root, ".env");
if (existsSync(envFile)) {
  const { config } = await import("dotenv");
  config({ path: envFile });
}

const PORT = Number(process.env.PORT || 3847);
const HOST = process.env.HOST || "0.0.0.0";
const store = createStore();

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false }));

function sendError(res, err, fallback = "Request failed.") {
  const status = err.status || 500;
  res.status(status).json({ ok: false, error: err.code || "error", message: err.message || fallback });
}

app.get("/api/health", (_req, res) => {
  const hub = hubConfig();
  res.json({
    ok: true,
    service: "sr1-warranty-director",
    clock: CLOCK_TZ,
    hub: { url: hub.url, configured: hub.configured },
    oemSubmit: false,
    forbidden: FORBIDDEN_ACTIONS,
  });
});

app.get("/api/meta", async (_req, res) => {
  try {
    const probe = await probeHub();
    res.json({
      ok: true,
      locations: LOCATIONS,
      oems: OEMS,
      gateA: GATE_A,
      clock: CLOCK_TZ,
      hub: probe,
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.get("/api/claims", async (req, res) => {
  try {
    const result = await store.list();
    const claims = applyQueueFilters(result.data || [], {
      store: req.query.store,
      oem: req.query.oem,
      q: req.query.q,
    });
    res.json({
      ok: true,
      source: result.source,
      reason: result.reason,
      count: claims.length,
      claims,
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.get("/api/claims/:id", async (req, res) => {
  try {
    const result = await store.get(req.params.id);
    if (!result.data) {
      res.status(404).json({ ok: false, error: "not_found", message: "Claim not found on hub or fixtures." });
      return;
    }
    const siblings = (await store.list()).data.filter((c) => c.roNumber === result.data.roNumber);
    res.json({
      ok: true,
      source: result.source,
      reason: result.reason,
      claim: result.data,
      sharedIdentity: siblings.flatMap((c) => (c.photos || []).filter((p) => p.sharedIdentity)),
      siblingJobs: siblings.map((c) => ({ id: c.id, jobTitle: c.jobTitle, jobNumber: c.jobNumber })),
    });
  } catch (err) {
    sendError(res, err);
  }
});

app.post("/api/claims/:id/ccc", async (req, res) => {
  try {
    const out = await store.saveCcc(req.params.id, req.body || {});
    res.status(out.ok ? 200 : 400).json(out);
  } catch (err) {
    sendError(res, err);
  }
});

app.post("/api/claims/:id/status", async (req, res) => {
  try {
    const out = await store.saveStatus(req.params.id, req.body?.status);
    res.status(out.ok ? 200 : 400).json(out);
  } catch (err) {
    sendError(res, err);
  }
});

app.post("/api/claims/:id/decision", async (req, res) => {
  try {
    const out = await store.decide(req.params.id, req.body?.decision, req.body?.note);
    res.status(out.ok ? 200 : 400).json({ ...out, oemFiled: false });
  } catch (err) {
    sendError(res, err);
  }
});

app.post("/api/claims/:id/override", async (req, res) => {
  try {
    const out = await store.setOverride(req.params.id, Boolean(req.body?.enabled));
    res.status(out.ok ? 200 : 400).json(out);
  } catch (err) {
    sendError(res, err);
  }
});

app.post("/api/packets", async (req, res) => {
  try {
    const packet = req.body?.packet ?? req.body;
    const out = await store.ingestPacket(packet);
    res.status(out.ok ? 200 : 400).json(out);
  } catch (err) {
    sendError(res, err);
  }
});

app.get("/api/activity", async (_req, res) => {
  try {
    const result = await store.activity();
    res.json({ ok: true, source: result.source, reason: result.reason, events: result.data });
  } catch (err) {
    sendError(res, err);
  }
});

function sendDoc404(res, detail) {
  res.status(404).json({
    ok: false,
    error: "not_found",
    message: detail,
    hubGetsTried: [
      "GET /api/v1/documents/{id} — 404 unknown route (2026-08-21)",
      "GET /api/v1/files/{id} — 404 unknown route",
      "GET /api/v1/invoices/{ro}/documents — 404 unknown route",
    ],
    hint: "Hub upload is POST /api/v1/invoices/{invoice_id}/documents (multipart). Review files from LOCAL_DOCS_DIR/RO_{ro}/{filename}.",
  });
}

app.get("/api/local-doc", (req, res) => {
  const path = resolveLocalDoc(req.query.ro, req.query.file);
  if (!path) {
    sendDoc404(res, "No local file under LOCAL_DOCS_DIR for that RO/filename.");
    return;
  }
  sendLocalFile(res, path);
});

app.get("/api/hub-doc/:id", (req, res) => {
  const path = resolveLocalDoc(req.query.ro, req.query.file);
  if (path) {
    sendLocalFile(res, path);
    return;
  }
  sendDoc404(
    res,
    `No working hub GET for document ${req.params.id}. File is not in LOCAL_DOCS_DIR.`,
  );
});

app.post("/api/oem/submit", (_req, res) => {
  res.status(403).json({
    ok: false,
    error: "oem_submit_disabled",
    message: "Director console will not file TYM Pulse or XCMG claims. Pause here and use the OEM desk.",
  });
});

app.use(express.static(join(root, "public")));

app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api/")) {
    next();
    return;
  }
  res.sendFile(join(root, "public", "index.html"));
});

function start(port = PORT, host = HOST) {
  return app.listen(port, host, () => {
    const hub = hubConfig();
    const mode = hub.configured ? "live hub (fallback fixtures if the key fails)" : "EXAMPLE fixtures";
    console.log(`SR1 Warranty Director  http://${host}:${port}`);
    console.log(`Data: ${mode}`);
    console.log("OEM submit: disabled (no Pulse / no XCMG file).");
  });
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) start();

export { app, start };
