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

function asStore(value, source) {
  const raw = String(value || "").toUpperCase();
  if (LOCATIONS.includes(raw)) return raw;
  return source === "mock" ? "TURNER" : raw;
}

function asOem(value, source) {
  const raw = String(value || "").toUpperCase();
  if (raw.includes("XCMG")) return "XCMG";
  if (raw.includes("TYM")) return "TYM";
  return source === "mock" ? "TYM" : raw;
}

function asHours(value) {
  if (value === undefined || value === null || value === "") return 0;
  const n = parseFloat(String(value).replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function asCustomer(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    return String(pick(value, ["name", "display_name", "label", "customer_name", "company"], ""));
  }
  return "";
}

function inferPhotoRole(raw) {
  const explicit = String(pick(raw, ["role", "assignment"], "")).trim();
  if (PHOTO_ROLES.includes(explicit)) return explicit;
  const blob = [raw.description, raw.filename, raw.name, raw.caption, raw.title, raw.kind, raw.type]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (/\bvin\b|serial.?plate|data.?plate/.test(blob)) return "VIN";
  if (/\bhours?\b|hour.?meter|hobbs|meter/.test(blob)) return "hours";
  if (/\b(whole.?unit|unit.?shot|overview|left side|right side|machine|tractor|excavator)\b/.test(blob)) return "unit";
  if (/\bin[-\s]?situ\b|on the machine|installed/.test(blob)) return "in-situ";
  if (/\bclose[-\s]?up\b|macro/.test(blob)) return "close-up";
  if (/\bpart[-\s]?off\b|on the bench|removed/.test(blob)) return "part-off";
  if (/\bafter[-\s]?repair\b|repaired|completed repair/.test(blob)) return "after-repair";
  const typed = String(pick(raw, ["kind", "type"], "")).trim();
  if (PHOTO_ROLES.includes(typed)) return typed;
  return "";
}

export function photoPreviewUrl({ id, filename, roNumber }) {
  const q = new URLSearchParams();
  if (roNumber) q.set("ro", String(roNumber));
  if (filename) q.set("file", String(filename));
  const suffix = q.toString() ? `?${q}` : "";
  return `/api/hub-doc/${encodeURIComponent(id)}${suffix}`;
}

export function localDocUrl({ filename, roNumber }) {
  const q = new URLSearchParams();
  if (roNumber) q.set("ro", String(roNumber));
  if (filename) q.set("file", String(filename));
  return `/api/local-doc?${q}`;
}

function normalizePhoto(raw, index, roNumber, source) {
  const role = inferPhotoRole(raw);
  const id = String(pick(raw, ["id", "photo_id", "doc_id"], `${index + 1}`));
  const filename = String(pick(raw, ["filename", "name", "file"], source === "mock" ? `EXAMPLE-photo-${index + 1}.svg` : `document-${id}`));
  const caption = String(
    pick(raw, ["description", "caption", "label", "title"], source === "mock" ? `EXAMPLE photo — ${role || "doc"}` : filename),
  );
  return {
    id,
    role,
    sharedIdentity: Boolean(raw.sharedIdentity ?? raw.shared_identity ?? SHARED_IDENTITY_ROLES.includes(role)),
    filename,
    caption,
    docType: String(pick(raw, ["doc_type", "docType"], "")),
    strengths: asArray(raw.strengths).map(String),
    weaknesses: asArray(raw.weaknesses).map(String),
    preview: raw.preview || raw.url || photoPreviewUrl({ id, filename, roNumber }),
    localPreview: localDocUrl({ filename, roNumber }),
    roNumber,
  };
}

function normalizePart(raw, index, source) {
  const mock = source === "mock";
  return {
    id: String(pick(raw, ["id", "part_id"], `part-${index + 1}`)),
    partNo: String(pick(raw, ["partNo", "part_no", "part_number", "sku"], mock ? "EXAMPLE-PN" : "")),
    description: String(pick(raw, ["description", "name", "desc"], mock ? "EXAMPLE part" : "")),
    qty: asHours(pick(raw, ["qty_req", "qty", "quantity", "qty_del"], 1)) || 1,
    cost: asHours(pick(raw, ["unit_retail", "unit_cost", "cost", "dealer_cost", "price", "ext_claim"], 0)),
  };
}

function normalizeLabor(raw, index, source) {
  const mock = source === "mock";
  const minutes = raw.duration_min ?? raw.durationMin;
  const hours = minutes != null && minutes !== ""
    ? asHours(minutes) / 60
    : asHours(pick(raw, ["hours", "time", "labor_hours"], 0));
  const tech = String(pick(raw, ["technician", "tech"], ""));
  const when = String(pick(raw, ["punch_date", "date"], ""));
  const punchLabel = [tech, when].filter(Boolean).join(" ");
  return {
    id: String(pick(raw, ["id", "labor_id"], `labor-${index + 1}`)),
    opCode: String(pick(raw, ["opCode", "op_code", "code", "start_time"], mock && !punchLabel ? "EXAMPLE-OP" : when || "")),
    description: String(pick(raw, ["description", "name", "desc"], punchLabel || (mock ? "EXAMPLE labor" : "Labor"))),
    hours,
    rate: asHours(pick(raw, ["rate"], 0)),
    technician: tech,
    punchDate: when,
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

function gateAFromHub(raw) {
  const readiness = raw.readiness && typeof raw.readiness === "object" ? raw.readiness : {};
  const direct = pick(raw, ["gateA", "gate_a", "eligibility", "coverage"], "");
  const nested = pick(readiness, ["gateA", "gate_a", "eligibility", "coverage"], "");
  if (direct) return normalizeGateA(direct);
  if (nested) return normalizeGateA(nested);
  if (typeof raw.readiness === "string" && /pay|eligib|question/i.test(raw.readiness)) {
    return normalizeGateA(raw.readiness);
  }
  for (const flag of asArray(raw.flags)) {
    const text = typeof flag === "string" ? flag : String(flag.message || flag.text || "");
    if (/CUSTOMER PAY|PROBABLY CUSTOMER PAY|PROBABLY ELIGIBLE|\bELIGIBLE\b|QUESTIONABLE/i.test(text)) {
      return normalizeGateA(text);
    }
  }
  return "QUESTIONABLE";
}

/**
 * Map a hub claim onto the Director record.
 * Live hub (verified 2026-08-21) nests VIN/hours on `unit`, labor on `punches`,
 * photos on `documents`. EXAMPLE strings are mock-only.
 */
export function normalizeClaim(raw, { source = "hub" } = {}) {
  if (!raw || typeof raw !== "object") {
    throw new Error("Claim payload was empty.");
  }
  const mock = source === "mock";
  const unit = raw.unit && typeof raw.unit === "object" ? raw.unit : {};
  const dates = raw.dates && typeof raw.dates === "object" ? raw.dates : {};
  const id = String(pick(raw, ["id", "claim_id", "claim_key", "key"], mock ? "unknown" : ""));
  const roNumber = String(pick(raw, ["roNumber", "ro_number", "ro", "invoice"], mock ? "EXAMPLE-RO-UNKNOWN" : ""));
  const cccSrc = raw.ccc && typeof raw.ccc === "object" ? raw.ccc : raw;
  const ccc = {
    complaint: String(pick(cccSrc, ["complaint", "ccc_complaint"], "")),
    cause: String(pick(cccSrc, ["cause", "ccc_cause"], "")),
    correction: String(pick(cccSrc, ["correction", "ccc_correction"], "")),
  };

  const photoRaw = asArray(pick(raw, ["documents", "photos", "images", "docs"], []));
  const photos = photoRaw.map((p, i) => normalizePhoto(p, i, roNumber, source));
  const parts = asArray(raw.parts).map((p, i) => normalizePart(p, i, source));

  const punches = asArray(raw.punches);
  let labor = punches.length
    ? punches.map((p, i) => normalizeLabor(p, i, source))
    : asArray(pick(raw, ["labor", "labour"], [])).map((p, i) => normalizeLabor(p, i, source));
  if (!labor.length && raw.labor_hours != null && raw.labor_hours !== "") {
    labor = [normalizeLabor({ hours: raw.labor_hours, description: "Labor hours" }, 0, source)];
  }

  const evidenceSrc = raw.evidence && typeof raw.evidence === "object" ? raw.evidence : {};
  const masterSrc = raw.master && typeof raw.master === "object" ? raw.master : {};
  const vin = String(
    pick(unit, ["vin", "serial", "pin"], pick(raw, ["vin", "serial", "pin"], mock ? "EXAMPLE-UNIT-UNKNOWN" : "")),
  );
  const hours = asHours(
    pick(unit, ["hours_in", "hours", "meter_hours"], pick(raw, ["hours", "meter_hours", "hour_meter"], 0)),
  );

  const draft = {
    id,
    claimKey: String(pick(raw, ["claimKey", "claim_key", "key"], id)),
    roNumber,
    store: asStore(pick(raw, ["store", "location", "branch"]), source),
    oem: asOem(pick(raw, ["oem", "manufacturer", "mfg"]), source),
    vin,
    hours,
    model: String(pick(unit, ["model"], pick(raw, ["model"], ""))),
    jobTitle: String(pick(raw, ["jobTitle", "job_title", "title", "complaint_short"], mock ? "EXAMPLE job" : "")),
    jobNumber: String(pick(raw, ["jobNumber", "job_number", "job"], "")),
    status: asStatus(pick(raw, ["status", "claim_status"])),
    gateA: gateAFromHub(raw),
    gateARationale: String(pick(raw, ["gateARationale", "gate_a_rationale", "eligibility_note"], "")),
    submitOverride: Boolean(raw.submitOverride ?? raw.submit_override ?? false),
    humanDecision: raw.humanDecision || raw.human_decision || null,
    humanDecisionNote: String(pick(raw, ["humanDecisionNote", "human_decision_note"], "")),
    ccc,
    techNotes: String(pick(raw, ["techNotes", "tech_notes", "notes", "technician_notes"], "")),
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
      customerLabel: asCustomer(pick(masterSrc, ["customerLabel", "customer_label", "customer"], raw.customer)),
      dateOfFailure: String(pick(dates, ["failure"], pick(masterSrc, ["dateOfFailure", "date_of_failure", "failure_date"], ""))),
      dateOfRepair: String(
        pick(dates, ["completed", "dms_completed"], pick(masterSrc, ["dateOfRepair", "date_of_repair", "repair_date"], "")),
      ),
      causalPart: String(pick(masterSrc, ["causalPart", "causal_part"], "")),
      warrantyType: String(pick(masterSrc, ["warrantyType", "warranty_type"], "")),
      authorization: String(pick(masterSrc, ["authorization", "auth"], "")),
    },
    claimValue: asHours(pick(raw, ["claim_value", "claimValue"], 0)),
    hubPath: String(pick(raw, ["url"], "")),
    openFlags: Number(raw.open_flags) || asArray(raw.flags).length,
    needsReview: raw.needsReview ?? raw.needs_review ?? asStatus(raw.status) === "needs_info",
    flags: asArray(raw.flags).map((f, i) => {
      if (typeof f === "string") {
        return { id: `flag-${i + 1}`, severity: "warn", category: "general", message: f, status: "open" };
      }
      return {
        id: String(pick(f, ["id"], `flag-${i + 1}`)),
        severity: String(pick(f, ["severity", "level"], "warn")),
        category: String(pick(f, ["category"], "general")),
        message: String(pick(f, ["message", "text"], "")),
        status: String(pick(f, ["status"], "open")),
      };
    }),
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
  if (payload.data && Array.isArray(payload.data.claims)) return payload.data.claims;
  if (Array.isArray(payload.items)) return payload.items;
  if (payload.claim && typeof payload.claim === "object") return [payload.claim];
  return [];
}

export function extractClaim(payload) {
  if (!payload) return null;
  if (payload.claim && typeof payload.claim === "object") return payload.claim;
  if (payload.data && !Array.isArray(payload.data) && typeof payload.data === "object" && !payload.data.claims) {
    return payload.data;
  }
  if (payload.id != null || payload.claim_id || payload.claim_key) return payload;
  const list = extractClaimList(payload);
  return list[0] || null;
}
