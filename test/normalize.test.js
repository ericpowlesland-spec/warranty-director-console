import assert from "node:assert/strict";
import { test } from "node:test";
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
