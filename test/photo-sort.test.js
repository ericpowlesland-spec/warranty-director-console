import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeClaim } from "../server/normalize.js";
import { roleFromSortEntry } from "../server/photo-sort.js";

test("hub doc_type=photo plus HOURS overlay is hours, not close-up", () => {
  const claim = normalizeClaim(
    {
      id: 47,
      ro_number: "564326",
      location: "ORONO",
      manufacturer: "XCMG",
      unit: { vin: "TESTVIN-ORONO-564326", hours_in: "11.70" },
      documents: [{ filename: "IMG_2185.jpeg", doc_type: "photo" }],
      ccc: { complaint: "TEST leak", cause: "TEST fitting", correction: "TEST clamp" },
    },
    {
      source: "hub",
      photoSort: {
        assignments: [
          {
            file: "IMG_2185.jpeg",
            assignment: "HOURS",
            auditor: [{ close_up: true }],
          },
        ],
      },
    },
  );
  assert.equal(claim.photos.length, 1);
  assert.equal(claim.photos[0].role, "hours");
  assert.notEqual(claim.photos[0].role, "close-up");
  assert.match(claim.photos[0].preview, /\/api\/local-doc\?/);
  assert.match(claim.photos[0].preview, /file=IMG_2185\.jpeg/);
});

test("doc_type=photo alone does not become close-up", () => {
  const claim = normalizeClaim(
    {
      id: 48,
      ro_number: "564326",
      documents: [{ filename: "IMG_9999.jpeg", doc_type: "photo" }],
    },
    { source: "hub" },
  );
  assert.equal(claim.photos[0].role, "");
  assert.notEqual(claim.photos[0].role, "close-up");
});

test("identity assignment wins over auditor close_up", () => {
  assert.equal(
    roleFromSortEntry({ assignment: "HOURS", auditor: [{ close_up: true }] }),
    "hours",
  );
  assert.equal(roleFromSortEntry({ assignment: "UNIT_ID", auditor: [{ close_up: true }] }), "VIN");
  assert.equal(roleFromSortEntry({ assignment: "VIN" }), "VIN");
  assert.equal(roleFromSortEntry({ assignment: "WHOLE_MACHINE" }), "unit");
  assert.equal(roleFromSortEntry({ assignment: "OTHER", auditor: [{ failure_location: true }] }), "in-situ");
  assert.equal(roleFromSortEntry({ assignment: "OTHER", auditor: [{ close_up: true }] }), "close-up");
  assert.equal(roleFromSortEntry({ assignment: "OTHER", auditor: [{ part_off: true }] }), "part-off");
  assert.equal(roleFromSortEntry({ assignment: "OTHER", auditor: [{ after_repair: true }] }), "after-repair");
});
