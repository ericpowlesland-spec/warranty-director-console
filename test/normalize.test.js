import assert from "node:assert/strict";
import { test } from "node:test";
import { HUB_CLAIM_47 } from "./hub-claim-47.js";
import { extractClaimList, normalizeClaim } from "../server/normalize.js";

test("normalize maps hub-style snake_case onto the Director record", () => {
  const claim = normalizeClaim({
    claim_key: "EXAMPLE-9",
    ro_number: "EXAMPLE-RO-9",
    location: "HOULTON",
    manufacturer: "XCMG",
    vin: "EXAMPLE-XCMG-UNIT-Z",
    meter_hours: 12,
    job_title: "EXAMPLE hose",
    status: "needs_info",
    eligibility: "probably_eligible",
    complaint: "EXAMPLE leak",
    cause: "EXAMPLE clamp",
    correction: "EXAMPLE clamp replace",
    parts: [{ part_no: "EXAMPLE-HOSE", description: "EXAMPLE hose", qty: 1, cost: 10 }],
  });
  assert.equal(claim.id, "EXAMPLE-9");
  assert.equal(claim.store, "HOULTON");
  assert.equal(claim.oem, "XCMG");
  assert.equal(claim.hours, 12);
  assert.equal(claim.gateA, "PROBABLY ELIGIBLE");
  assert.equal(claim.ccc.complaint, "EXAMPLE leak");
  assert.equal(claim.parts[0].partNo, "EXAMPLE-HOSE");
  assert.ok(claim.gateC.total >= 0);
});

test("extractClaimList accepts { claims }, { data }, or an array", () => {
  assert.equal(extractClaimList({ claims: [{ id: "a" }] }).length, 1);
  assert.equal(extractClaimList({ data: [{ id: "b" }] }).length, 1);
  assert.equal(extractClaimList([{ id: "c" }]).length, 1);
  assert.equal(extractClaimList({ ok: true }).length, 0);
});

test("normalize flattens live hub claim 47 / RO 564326 shape", () => {
  const claim = normalizeClaim(HUB_CLAIM_47, { source: "hub" });
  assert.equal(claim.id, "47");
  assert.equal(claim.roNumber, "564326");
  assert.equal(claim.store, "ORONO");
  assert.equal(claim.oem, "XCMG");
  assert.equal(claim.vin, "TESTVIN-ORONO-564326");
  assert.notEqual(claim.vin, "EXAMPLE-UNIT-UNKNOWN");
  assert.equal(claim.hours, 11.7);
  assert.equal(claim.model, "TEST-XE35U");
  assert.equal(claim.jobTitle, "TEST — travel leak at fitting");
  assert.equal(claim.ccc.complaint.includes("TEST operator"), true);
  assert.equal(claim.master.dateOfFailure, "2026-08-04");
  assert.equal(claim.master.customerLabel, "");
  assert.equal(claim.labor.length, 1);
  assert.equal(claim.labor[0].hours, 2.7);
  assert.match(claim.labor[0].description, /TEST TECH/);
  assert.equal(claim.parts.length, 3);
  assert.equal(claim.parts[0].partNo, "TEST-HOSE-1");
  assert.equal(claim.parts[0].qty, 1);
  assert.equal(claim.parts[0].cost, 62.5);
  assert.equal(claim.photos.length, 10);
  assert.equal(claim.photos[0].filename, "test-564326-vin.jpg");
  assert.equal(claim.photos[0].role, "VIN");
  assert.match(claim.photos[0].preview, /\/api\/hub-doc\/501/);
  assert.ok(!JSON.stringify(claim).includes("EXAMPLE-UNIT-UNKNOWN"));
  assert.ok(!claim.photos.some((p) => String(p.filename).startsWith("EXAMPLE-")));
});
