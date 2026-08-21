import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { app } from "../server/index.js";
import { normalizeClaim } from "../server/normalize.js";
import { HUB_CLAIM_47 } from "./hub-claim-47.js";

function listen() {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function json(server, path, options = {}) {
  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}${path}`, options);
  return { status: res.status, body: await res.json() };
}

test("health, queue, workstation, activity, gates, approval, no OEM file", async (t) => {
  const server = await listen();
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));

  const health = await json(server, "/api/health");
  assert.equal(health.body.ok, true);
  assert.equal(health.body.oemSubmit, false);

  const list = await json(server, "/api/claims");
  assert.equal(list.body.ok, true);
  assert.ok(list.body.claims.length >= 5);
  assert.ok(list.body.claims.some((c) => c.gateA === "CUSTOMER PAY"));
  const payFirst = list.body.claims.findIndex((c) => c.gateA === "CUSTOMER PAY" || c.gateA === "PROBABLY CUSTOMER PAY");
  const eligible = list.body.claims.findIndex((c) => c.gateA === "ELIGIBLE");
  assert.ok(payFirst >= 0 && payFirst < eligible);

  const id = list.body.claims.find((c) => c.id === "ex-8805")?.id || list.body.claims[0].id;
  const one = await json(server, `/api/claims/${id}`);
  assert.equal(one.body.ok, true);
  assert.ok(one.body.claim.ccc);
  assert.ok(Array.isArray(one.body.claim.gateB));
  assert.ok(one.body.sharedIdentity);

  const activity = await json(server, "/api/activity");
  assert.equal(activity.body.ok, true);
  assert.ok(activity.body.events.length >= 1);

  const blocked = list.body.claims.find((c) => c.gateC.total < 80 && !c.submitOverride);
  assert.ok(blocked);
  assert.equal(blocked.submitUi.allowed, false);

  const oem = await json(server, "/api/oem/submit", { method: "POST" });
  assert.equal(oem.status, 403);
  assert.equal(oem.body.ok, false);

  const page = await fetch(`http://127.0.0.1:${server.address().port}/`);
  const html = await page.text();
  assert.match(html, /Director/);
  assert.match(html, /Morning/);

  const mapped = normalizeClaim(HUB_CLAIM_47, { source: "hub" });
  assert.equal(mapped.vin, "TESTVIN-ORONO-564326");
  assert.notEqual(mapped.vin, "EXAMPLE-UNIT-UNKNOWN");

  const root = mkdtempSync(join(tmpdir(), "sr1-docs-"));
  mkdirSync(join(root, "RO_564326"));
  writeFileSync(join(root, "RO_564326", "test-564326-vin.jpg"), "test-bytes");
  process.env.LOCAL_DOCS_DIR = root;
  const doc = await fetch(
    `http://127.0.0.1:${server.address().port}/api/local-doc?ro=564326&file=test-564326-vin.jpg`,
  );
  assert.equal(doc.status, 200);
  assert.equal(await doc.text(), "test-bytes");
  const missing = await json(server, "/api/hub-doc/501?ro=564326&file=no-such.jpg");
  assert.equal(missing.status, 404);
});
