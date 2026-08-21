import {
  GATE_A,
  GATE_A_RANK,
  GATE_C_PASS,
  GATE_C_WEIGHTS,
  PHOTO_ROLES,
  SHARED_IDENTITY_ROLES,
  TYM_CCC_LIMITS,
} from "./constants.js";

const FLAG_IN_CCC = /\b(FLAG\s*:|\[FLAG|GATE\s*[ABC]\b|CUSTOMER PAY|PROBABLY CUSTOMER PAY|PROBABLY ELIGIBLE)\b/i;

export function isCustomerPay(gateA) {
  return gateA === "CUSTOMER PAY" || gateA === "PROBABLY CUSTOMER PAY";
}

export function normalizeGateA(value) {
  if (!value) return "QUESTIONABLE";
  const raw = String(value).trim().toUpperCase().replace(/[_-]+/g, " ");
  const hit = GATE_A.find((label) => label === raw);
  if (hit) return hit;
  if (raw.includes("CUSTOMER") && raw.includes("PAY") && raw.includes("PROBAB")) {
    return "PROBABLY CUSTOMER PAY";
  }
  if (raw.includes("CUSTOMER") && raw.includes("PAY")) return "CUSTOMER PAY";
  if (raw.includes("PROBAB") && raw.includes("ELIG")) return "PROBABLY ELIGIBLE";
  if (raw === "ELIGIBLE" || raw === "PASS") return "ELIGIBLE";
  return "QUESTIONABLE";
}

export function cccLimitIssues(ccc = {}, oem = "TYM") {
  const issues = [];
  for (const field of ["complaint", "cause", "correction"]) {
    const text = String(ccc[field] || "");
    const cap = TYM_CCC_LIMITS[field];
    if (oem === "TYM" && text.length > cap) {
      issues.push(`${field} is ${text.length} chars; TYM cap is ${cap}.`);
    }
    if (FLAG_IN_CCC.test(text)) {
      issues.push(`${field} contains a flag/verdict. Flags never go inside Complaint/Cause/Correction.`);
    }
  }
  return issues;
}

function clamp(n, max) {
  return Math.max(0, Math.min(max, n));
}

function hasRole(photos, role) {
  return (photos || []).some((p) => p.role === role && p.assigned !== false);
}

export function scoreIdentity(claim) {
  const max = GATE_C_WEIGHTS.identity;
  let n = 0;
  if (claim.vin && String(claim.vin).trim()) n += 7;
  if (Number(claim.hours) > 0) n += 6;
  if (hasRole(claim.photos, "unit") || hasRole(claim.photos, "VIN")) n += 7;
  return clamp(n, max);
}

export function scoreText(text, max, { min = 20, cap = 255 } = {}) {
  const value = String(text || "").trim();
  if (!value) return 0;
  if (FLAG_IN_CCC.test(value)) return Math.min(4, max);
  if (value.length < min) return Math.round(max * 0.35);
  if (value.length > cap) return Math.round(max * 0.7);
  return max;
}

export function scorePhotos(photos = []) {
  const max = GATE_C_WEIGHTS.photos;
  const jobRoles = PHOTO_ROLES.filter((r) => !SHARED_IDENTITY_ROLES.includes(r));
  const hits = jobRoles.filter((role) => hasRole(photos, role)).length;
  if (hits < 2) return 0;
  return clamp(Math.round((hits / jobRoles.length) * max), max);
}

export function scorePartsLabor(claim) {
  const max = GATE_C_WEIGHTS.partsLabor;
  const parts = (claim.parts || []).length > 0;
  const labor = (claim.labor || []).length > 0;
  if (parts && labor) return max;
  if (parts || labor) return Math.round(max / 2);
  return 0;
}

export function scoreConsistency(claim) {
  const max = GATE_C_WEIGHTS.consistency;
  const conflicts = claim.cirConflicts || [];
  if (conflicts.length >= 3) return 0;
  if (conflicts.length === 2) return 3;
  if (conflicts.length === 1) return 6;
  return max;
}

export function computeGateC(claim) {
  const photos = claim.photos || [];
  const inspected = hasRole(photos, "close-up") || hasRole(photos, "part-off");
  let cause = scoreText(claim.ccc?.cause, GATE_C_WEIGHTS.cause, {
    min: 40,
    cap: TYM_CCC_LIMITS.cause,
  });
  let correction = scoreText(claim.ccc?.correction, GATE_C_WEIGHTS.correction, {
    min: 20,
    cap: TYM_CCC_LIMITS.correction,
  });
  if (!inspected) {
    cause = Math.min(cause, 8);
    correction = Math.min(correction, 6);
  }
  const breakdown = {
    identity: scoreIdentity(claim),
    complaint: scoreText(claim.ccc?.complaint, GATE_C_WEIGHTS.complaint, {
      min: 20,
      cap: TYM_CCC_LIMITS.complaint,
    }),
    cause,
    correction,
    photos: scorePhotos(photos),
    partsLabor: scorePartsLabor(claim),
    consistency: scoreConsistency(claim),
  };
  const rawMax = Object.values(GATE_C_WEIGHTS).reduce((sum, n) => sum + n, 0);
  const raw = Object.values(breakdown).reduce((sum, n) => sum + n, 0);
  const total = Math.round((raw / rawMax) * 100);
  return { ...breakdown, total: clamp(total, 100), max: 100, raw, rawMax };
}

export function computeGateB(claim) {
  const photos = claim.photos || [];
  const cccIssues = cccLimitIssues(claim.ccc, claim.oem);
  const items = [
    {
      id: "vin",
      label: "VIN plate readable (shared identity)",
      result: hasRole(photos, "VIN") ? "PASS" : "FAIL",
      note: hasRole(photos, "VIN") ? "VIN photo assigned." : "No VIN photo on this RO.",
    },
    {
      id: "hours",
      label: "Hour meter readable (shared identity)",
      result: hasRole(photos, "hours") ? "PASS" : "FAIL",
      note: hasRole(photos, "hours") ? "Hour-meter photo assigned." : "No hour-meter photo on this RO.",
    },
    {
      id: "unit",
      label: "Whole unit in frame (shared identity)",
      result: hasRole(photos, "unit") ? "PASS" : "WARN",
      note: hasRole(photos, "unit") ? "Unit photo assigned." : "Whole-unit photo missing.",
    },
    {
      id: "insitu",
      label: "Failed area in-situ",
      result: hasRole(photos, "in-situ") ? "PASS" : "FAIL",
      note: hasRole(photos, "in-situ") ? "In-situ photo assigned." : "Need the failure on the machine.",
    },
    {
      id: "closeup",
      label: "Close-up of failed part",
      result: hasRole(photos, "close-up") ? "PASS" : "WARN",
      note: hasRole(photos, "close-up") ? "Close-up assigned." : "Close-up missing.",
    },
    {
      id: "partoff",
      label: "Causal part off the machine",
      result: hasRole(photos, "part-off") ? "PASS" : "WARN",
      note: hasRole(photos, "part-off") ? "Part-off assigned." : "Part-off photo missing.",
    },
    {
      id: "after",
      label: "After-repair photo",
      result: hasRole(photos, "after-repair") ? "PASS" : "WARN",
      note: hasRole(photos, "after-repair") ? "After-repair assigned." : "After-repair photo missing.",
    },
    {
      id: "hours_value",
      label: "Hours recorded on the claim",
      result: Number(claim.hours) > 0 ? "PASS" : "FAIL",
      note: Number(claim.hours) > 0 ? `${claim.hours} hours on the ticket.` : "Hours blank.",
    },
    {
      id: "ccc_caps",
      label: "CCC within TYM 255 / 2000 / 255 and no flags in fields",
      result: cccIssues.length ? "FAIL" : claim.ccc?.complaint && claim.ccc?.cause && claim.ccc?.correction ? "PASS" : "WARN",
      note: cccIssues[0] || "CCC fields are clean of flag text.",
    },
    {
      id: "tech",
      label: "Tech notes present",
      result: String(claim.techNotes || "").trim() ? "PASS" : "WARN",
      note: String(claim.techNotes || "").trim() ? "Tech notes on file." : "No tech notes.",
    },
    {
      id: "parts",
      label: "Parts lines present",
      result: (claim.parts || []).length ? "PASS" : "WARN",
      note: `${(claim.parts || []).length} part line(s).`,
    },
    {
      id: "labor",
      label: "Labor lines present",
      result: (claim.labor || []).length ? "PASS" : "WARN",
      note: `${(claim.labor || []).length} labor line(s).`,
    },
  ];
  return items;
}

export function submitUiAllowed(claim) {
  const total = claim.gateC?.total ?? computeGateC(claim).total;
  return {
    allowed: total >= GATE_C_PASS || Boolean(claim.submitOverride),
    reason:
      total >= GATE_C_PASS
        ? `Gate C ${total}/100 meets the ${GATE_C_PASS} floor.`
        : claim.submitOverride
          ? `Gate C ${total}/100 is under ${GATE_C_PASS}; explicit override is set.`
          : `Gate C ${total}/100 is under ${GATE_C_PASS}. Set an explicit override to unlock the pause-before-OEM control.`,
  };
}

/**
 * Morning queue: never hide customer-pay, then Gate A rank, then Gate C.
 * `leadReview` puts needs-review rows ahead of the rest inside each Gate A bucket.
 */
export function sortQueue(claims, { leadReview = true } = {}) {
  const pinned = [];
  const rest = [];
  for (const claim of claims) {
    if (isCustomerPay(claim.gateA)) pinned.push(claim);
    else rest.push(claim);
  }
  const byGate = (a, b) => {
    const ga = GATE_A_RANK[a.gateA] ?? 99;
    const gb = GATE_A_RANK[b.gateA] ?? 99;
    if (ga !== gb) return ga - gb;
    if (leadReview) {
      const ra = a.needsReview ? 0 : 1;
      const rb = b.needsReview ? 0 : 1;
      if (ra !== rb) return ra - rb;
    }
    const ca = a.gateC?.total ?? 0;
    const cb = b.gateC?.total ?? 0;
    if (cb !== ca) return cb - ca;
    return String(a.roNumber).localeCompare(String(b.roNumber));
  };
  return [...pinned.sort(byGate), ...rest.sort(byGate)];
}

export function applyQueueFilters(claims, filters = {}) {
  const { store, oem, q } = filters;
  const needle = String(q || "").trim().toLowerCase();
  const matched = claims.filter((claim) => {
    if (store && claim.store !== store) return false;
    if (oem && claim.oem !== oem) return false;
    if (!needle) return true;
    const hay = [claim.roNumber, claim.jobTitle, claim.vin, claim.id, claim.store, claim.oem]
      .join(" ")
      .toLowerCase();
    return hay.includes(needle);
  });
  const hiddenPay = claims.filter((c) => isCustomerPay(c.gateA) && !matched.includes(c));
  return sortQueue([...matched, ...hiddenPay]);
}
