/** Shared Director domain — keep UI, mock, and live adapter on one vocabulary. */

export const LOCATIONS = ["TURNER", "ORONO", "CARIBOU", "HOULTON"];

export const OEMS = ["TYM", "XCMG"];

/** Gate A buckets. Customer-pay first so a shop never buries a no-claim. */
export const GATE_A = [
  "CUSTOMER PAY",
  "PROBABLY CUSTOMER PAY",
  "QUESTIONABLE",
  "PROBABLY ELIGIBLE",
  "ELIGIBLE",
];

export const GATE_A_RANK = Object.fromEntries(GATE_A.map((label, i) => [label, i]));

export const CLAIM_STATUSES = ["needs_info", "submitted"];

export const HUMAN_DECISIONS = ["approve", "hold", "customer_pay"];

export const SPECIALISTS = [
  "Coverage Gate A",
  "CCC Writer",
  "Photo Auditor",
  "CIR conflict log",
  "Intake",
];

export const PHOTO_ROLES = [
  "VIN",
  "hours",
  "unit",
  "in-situ",
  "close-up",
  "part-off",
  "after-repair",
];

/** Shared-identity roles travel with every job on the same RO. */
export const SHARED_IDENTITY_ROLES = ["VIN", "hours", "unit"];

/** TYM Pulse CCC caps. Flags never go inside these fields. */
export const TYM_CCC_LIMITS = {
  complaint: 255,
  cause: 2000,
  correction: 255,
};

export const GATE_C_WEIGHTS = {
  identity: 20,
  complaint: 20,
  cause: 20,
  correction: 15,
  photos: 10,
  partsLabor: 10,
  consistency: 10,
};

export const GATE_C_PASS = 80;

export const CLOCK_TZ = "America/New_York";

export const KNOWN_HUB_ROUTES = [
  { method: "GET", path: "/api/v1/claims", purpose: "List claims" },
  { method: "GET", path: "/api/v1/claims/{id}", purpose: "One claim" },
  { method: "POST", path: "/api/v1/claims/{id}/ccc", purpose: "Save Complaint/Cause/Correction on the hub" },
  { method: "POST", path: "/api/v1/claims/{id}/status", purpose: "Set hub status (needs_info / submitted)" },
  { method: "POST", path: "/api/v1/packets", purpose: "Ingest a packet into the hub" },
];

/** Routes this console will never call, even if a key is present. */
export const FORBIDDEN_ACTIONS = [
  "TYM Pulse claim file / auto-submit",
  "XCMG OEM claim file / auto-submit",
  "Mass-submit",
  "Scrape Pulse or XCMG",
];
