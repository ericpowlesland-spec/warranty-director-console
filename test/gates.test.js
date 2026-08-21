import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyQueueFilters,
  cccLimitIssues,
  computeGateC,
  isCustomerPay,
  sortQueue,
  submitUiAllowed,
} from "../server/gates.js";

test("customer-pay buckets stay visible", () => {
  assert.equal(isCustomerPay("CUSTOMER PAY"), true);
  assert.equal(isCustomerPay("PROBABLY CUSTOMER PAY"), true);
  assert.equal(isCustomerPay("ELIGIBLE"), false);
});

test("queue sorts customer-pay first, then Gate A, then Gate C", () => {
  const rows = [
    { roNumber: "EXAMPLE-RO-2", gateA: "ELIGIBLE", gateC: { total: 90 }, needsReview: true },
    { roNumber: "EXAMPLE-RO-1", gateA: "CUSTOMER PAY", gateC: { total: 40 }, needsReview: true },
    { roNumber: "EXAMPLE-RO-3", gateA: "QUESTIONABLE", gateC: { total: 70 }, needsReview: true },
    { roNumber: "EXAMPLE-RO-4", gateA: "PROBABLY CUSTOMER PAY", gateC: { total: 30 }, needsReview: false },
  ];
  const sorted = sortQueue(rows);
  assert.equal(sorted[0].gateA, "CUSTOMER PAY");
  assert.equal(sorted[1].gateA, "PROBABLY CUSTOMER PAY");
  assert.equal(sorted[2].gateA, "QUESTIONABLE");
  assert.equal(sorted[3].gateA, "ELIGIBLE");
});

test("store filter never drops a customer-pay call", () => {
  const rows = [
    { roNumber: "EXAMPLE-RO-T", store: "TURNER", oem: "TYM", gateA: "CUSTOMER PAY", jobTitle: "wear", vin: "EXAMPLE-A", id: "a", gateC: { total: 20 }, needsReview: true },
    { roNumber: "EXAMPLE-RO-O", store: "ORONO", oem: "TYM", gateA: "ELIGIBLE", jobTitle: "hydro", vin: "EXAMPLE-B", id: "b", gateC: { total: 90 }, needsReview: true },
  ];
  const filtered = applyQueueFilters(rows, { store: "ORONO" });
  assert.equal(filtered.some((c) => c.gateA === "CUSTOMER PAY"), true);
  assert.equal(filtered.some((c) => c.store === "ORONO"), true);
});

test("submit UI locked under 80 unless override", () => {
  const blocked = submitUiAllowed({ gateC: { total: 79 }, submitOverride: false });
  assert.equal(blocked.allowed, false);
  const passed = submitUiAllowed({ gateC: { total: 80 }, submitOverride: false });
  assert.equal(passed.allowed, true);
  const overridden = submitUiAllowed({ gateC: { total: 50 }, submitOverride: true });
  assert.equal(overridden.allowed, true);
});

test("CCC rejects flags and TYM over-length", () => {
  const flagged = cccLimitIssues({ complaint: "CUSTOMER PAY do not write this here", cause: "ok", correction: "ok" }, "TYM");
  assert.ok(flagged.length >= 1);
  const long = "x".repeat(256);
  const over = cccLimitIssues({ complaint: long, cause: "enough text", correction: "ok" }, "TYM");
  assert.ok(over.some((m) => m.includes("255")));
});

test("Gate C weights sum to 100", () => {
  const score = computeGateC({
    vin: "EXAMPLE-TYM-UNIT-A",
    hours: 88,
    ccc: {
      complaint: "EXAMPLE customer reports no travel after a cold start in the yard.",
      cause: "EXAMPLE hydrostatic pump will not build charge. Filter is clean and oil is at the mark on this EXAMPLE unit.",
      correction: "EXAMPLE replace the hydrostatic pump, refill, purge, confirm travel.",
    },
    photos: [
      { role: "VIN" },
      { role: "hours" },
      { role: "unit" },
      { role: "in-situ" },
      { role: "close-up" },
      { role: "part-off" },
      { role: "after-repair" },
    ],
    parts: [{ id: "1" }],
    labor: [{ id: "1" }],
    cirConflicts: [],
  });
  assert.equal(score.total, 100);
  assert.equal(score.identity, 20);
  assert.equal(score.photos, 10);
});
