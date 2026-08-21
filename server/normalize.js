import { computeGateB, computeGateC, normalizeGateA } from "./gates.js";
import { CLAIM_STATUSES, LOCATIONS, PHOTO_ROLES, SHARED_IDENTITY_ROLES } from "./constants.js";

function pick(obj, keys, fallback = "") {
  if (!obj || typeof obj !== "object") return fallback;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== "") return obj[key];
  }
  return fallback;
}

function asArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (Array.isArray(value.items)) return value.items;
  if (Array.isArray(value.data)) return value.data;
  return [];
}

function asStatus(value) {
  const raw = String(value || "needs_info").toLowerCase().replace(/[\s-]+/g, "_");
  if (raw === "submitted" || raw === "filed" || raw === "sent") return "submitted";
  return "needs_info";
}

function asStore(value) {
  const raw = String(value || "").toUpperCase();
  return LOCATIONS.includes(raw) ? raw : LOCATIONS[0];
}

function asOem(value) {
  const raw = String(value || "").toUpperCase();
  if (raw.includes("XCMG")) return "XCMG";
  return "TYM";
}

function asRole(value) {
  const raw = String(value || "").toLowerCase();
  const hit = PHOTO_ROLES.find((role) => raw === role.toLowerCase() || raw.includes(role.toLowerCase()));
  return hit || "close-up";
}

function normalizePhoto(raw, index, roNumber) {
  const role = asRole(pick(raw, ["role", "assignment", "kind", "type"], "close-up"));
  return {
    id: String(pick(raw, ["id", "photo_id", "doc_id"], `photo-${index + 1}`)),
    role,
    sharedIdentity: Boolean(raw.sharedIdentity ?? raw.shared_identity ?? SHARED_IDENTITY_ROLES.includes(role)),
    filename: String(pick(raw, ["filename", "name", "file"], `EXAMPLE-photo-${index + 1}.svg`)),
    caption: String(pick(raw, ["caption", "label", "title"], `EXAMPLE photo — ${role}`)),
    strengths: asArray(raw.strengths).map(String),
    weaknesses: asArray(raw.weaknesses).map(String),
    preview: raw.preview || raw.url || "",
    roNumber,
  };
}

function normalizePart(raw, index) {
  return {
    id: String(pick(raw, ["id", "part_id"], `part-${index + 1}`)),
    partNo: String(pick(raw, ["partNo", "part_no", "part_number", "sku"], "EXAMPLE-PN")),
    description: String(pick(raw, ["description", "name", "desc"], "EXAMPLE part")),
    qty: Number(pick(raw, ["qty", "quantity"], 1)) || 1,
    cost: Number(pick(raw, ["cost", "dealer_cost", "price"], 0)) || 0,
  };
}

function normalizeLabor(raw, index) {
  return {
    id: String(pick(raw, ["id", "labor_id"], `labor-${index + 1}`)),
    opCode: String(pick(raw, ["opCode", "op_code", "code"], "EXAMPLE-OP")),
    description: String(pick(raw, ["description", "name", "desc"], "EXAMPLE labor")),
    hours: Number(pick(raw, ["hours", "time"], 0)) || 0,
    rate: Number(pick(raw, ["rate"], 0)) || 0,
  };
}

function normalizeEvent(raw, index, claimId) {
  return {
    id: String(pick(raw, ["id", "event_id"], `evt-${claimId}-${index + 1}`)),
    claimId,
    specialist: String(pick(raw, ["specialist", "agent", "source"], "Intake")),
    summary: String(pick(raw, ["summary", "text", "message", "note"], "Update")),
    timestamp: String(pick(raw, ["timestamp", "created_at", "at"], new Date().toISOString())),
  };
}

/**
 * Map a hub claim (unknown exact shape) onto the Director record.
 * Unknown fields are ignored. Missing Director fields are filled so the UI stays real.
 */
export function normalizeClaim(raw, { source = "hub" } = {}) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Claim payload was empty.");
  }
  const id = String(pick(raw, ["id", "claim_id", "claim_key", "key"], "unknown"));
  const roNumber = String(pick(raw, ["roNumber", "ro_number", "ro", "invoice"], "EXAMPLE-RO-UNKNOWN"));
  const cccSrc = raw.ccc && typeof raw.ccc === "object" ? raw.ccc : raw;
  const ccc = {
    complaint: String(pick(cccSrc, ["complaint", "ccc_complaint"], "")),
    cause: String(pick(cccSrc, ["cause", "ccc_cause"], "")),
    correction: String(pick(cccSrc, ["correction", "ccc_correction"], "")),
  };
  const photos = asArray(pick(raw, ["photos", "images", "docs"], [])).map((p, i) =>
    normalizePhoto(p, i, roNumber),
  );
  const parts = asArray(raw.parts).map(normalizePart);
  const labor = asArray(pick(raw, ["labor", "labour"], [])).map(normalizeLabor);
  const evidenceSrc = raw.evidence && typeof raw.evidence === "object" ? raw.evidence : {};
  const masterSrc = raw.master && typeof raw.master === "object" ? raw.master : raw;
  const draft = {
    id,
    claimKey: String(pick(raw, ["claimKey", "claim_key", "key"], id)),
    roNumber,
    store: asStore(pick(raw, ["store", "location", "branch"])),
    oem: asOem(pick(raw, ["oem", "manufacturer", "mfg"])),
    vin: String(pick(raw, ["vin", "serial", "pin"], "EXAMPLE-UNIT-UNKNOWN")),
    hours: Number(pick(raw, ["hours", "meter_hours", "hour_meter"], 0)) || 0,
    jobTitle: String(pick(raw, ["jobTitle", "job_title", "title", "complaint_short"], "EXAMPLE job")),
    jobNumber: String(pick(raw, ["jobNumber", "job_number", "job"], "")),
    status: asStatus(pick(raw, ["status", "claim_status"])),
    gateA: normalizeGateA(pick(raw, ["gateA", "gate_a", "eligibility", "coverage"])),
    gateARationale: String(pick(raw, ["gateARationale", "gate_a_rationale", "eligibility_note"], "")),
    submitOverride: Boolean(raw.submitOverride ?? raw.submit_override ?? false),
    humanDecision: raw.humanDecision || raw.human_decision || null,
    humanDecisionNote: String(pick(raw, ["humanDecisionNote", "human_decision_note"], "")),
    ccc,
    techNotes: String(pick(raw, ["techNotes", "tech_notes", "notes"], "")),
    parts,
    labor,
    evidence: {
      proven_facts: asArray(pick(evidenceSrc, ["proven_facts", "provenFacts", "facts"], [])).map(String),
      unsupported_statements: asArray(
        pick(evidenceSrc, ["unsupported_statements", "unsupportedStatements", "unsupported"], []),
      ).map(String),
    },
    photos,
    master: {
      customerLabel: String(pick(masterSrc, ["customerLabel", "customer_label", "customer"], "EXAMPLE customer")),
      dateOfFailure: String(pick(masterSrc, ["dateOfFailure", "date_of_failure", "failure_date"], "")),
      dateOfRepair: String(pick(masterSrc, ["dateOfRepair", "date_of_repair", "repair_date"], "")),
      causalPart: String(pick(masterSrc, ["causalPart", "causal_part"], "")),
      warrantyType: String(pick(masterSrc, ["warrantyType", "warranty_type"], "")),
      authorization: String(pick(masterSrc, ["authorization", "auth"], "")),
    },
    needsReview: raw.needsReview ?? raw.needs_review ?? asStatus(raw.status) === "needs_info",
    flags: asArray(raw.flags).map((f, i) => ({
      id: String(pick(f, ["id"], `flag-${i + 1}`)),
      severity: String(pick(f, ["severity", "level"], "warn")),
      category: String(pick(f, ["category"], "general")),
      message: String(pick(f, ["message", "text"], "")),
      status: String(pick(f, ["status"], "open")),
    })),
    cirConflicts: asArray(pick(raw, ["cirConflicts", "cir_conflicts", "conflicts"], [])).map(String),
    activity: asArray(pick(raw, ["activity", "events", "agent_activity"], [])).map((e, i) =>
      normalizeEvent(e, i, id),
    ),
    source,
  };

  const storedC = raw.gateC && typeof raw.gateC === "object" ? raw.gateC : raw.gate_c;
  draft.gateC = storedC && Number.isFinite(Number(storedC.total))
    ? {
        identity: Number(storedC.identity) || 0,
        complaint: Number(storedC.complaint) || 0,
        cause: Number(storedC.cause) || 0,
        correction: Number(storedC.correction) || 0,
        photos: Number(storedC.photos) || 0,
        partsLabor: Number(storedC.partsLabor ?? storedC.parts_labor) || 0,
        consistency: Number(storedC.consistency) || 0,
        total: Number(storedC.total) || 0,
        max: 100,
      }
    : computeGateC(draft);
  draft.gateB = Array.isArray(raw.gateB) && raw.gateB.length ? raw.gateB : computeGateB(draft);
  if (!CLAIM_STATUSES.includes(draft.status)) draft.status = "needs_info";
  return draft;
}

export function extractClaimList(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.claims)) return payload.claims;
  if (Array.isArray(payload.data)) return payload.data;
  if (Array.isArray(payload.items)) return payload.items;
  if (payload.claim && typeof payload.claim === "object") return [payload.claim];
  return [];
}

export function extractClaim(payload) {
  if (!payload) return null;
  if (payload.claim && typeof payload.claim === "object") return payload.claim;
  if (payload.data && !Array.isArray(payload.data) && typeof payload.data === "object") return payload.data;
  if (payload.id || payload.claim_id || payload.claim_key) return payload;
  const list = extractClaimList(payload);
  return list[0] || null;
}
