import { cloneFixtures } from "./fixtures.js";
import { nowIso } from "./clock.js";
import { cccLimitIssues, computeGateB, computeGateC } from "./gates.js";
import { normalizeClaim } from "./normalize.js";

export function createMockStore() {
  const claims = new Map(cloneFixtures().map((c) => [c.id, normalizeClaim(c, { source: "mock" })]));

  function list() {
    return [...claims.values()].map((c) => refresh(c));
  }

  function get(id) {
    const claim = claims.get(String(id));
    return claim ? refresh(claim) : null;
  }

  function refresh(claim) {
    claim.gateC = computeGateC(claim);
    claim.gateB = computeGateB(claim);
    return claim;
  }

  function addActivity(claim, specialist, summary) {
    claim.activity = claim.activity || [];
    claim.activity.push({
      id: `local-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      claimId: claim.id,
      specialist,
      summary,
      timestamp: nowIso(),
    });
  }

  function saveCcc(id, ccc) {
    const claim = claims.get(String(id));
    if (!claim) return { ok: false, error: "not_found", message: "EXAMPLE / mock claim not found." };
    const next = {
      complaint: String(ccc.complaint ?? claim.ccc.complaint ?? ""),
      cause: String(ccc.cause ?? claim.ccc.cause ?? ""),
      correction: String(ccc.correction ?? claim.ccc.correction ?? ""),
    };
    const issues = cccLimitIssues(next, claim.oem);
    if (issues.length) {
      return { ok: false, error: "ccc_rejected", message: issues[0], issues };
    }
    claim.ccc = next;
    addActivity(claim, "CCC Writer", "Director saved CCC (flags kept out of the three fields).");
    return { ok: true, claim: refresh(claim), message: "CCC saved on the fixture record. Not filed to any OEM." };
  }

  function saveStatus(id, status) {
    const claim = claims.get(String(id));
    if (!claim) return { ok: false, error: "not_found", message: "EXAMPLE / mock claim not found." };
    const next = status === "submitted" ? "submitted" : "needs_info";
    claim.status = next;
    claim.needsReview = next === "needs_info";
    addActivity(claim, "Intake", `Hub-style status set to ${next}. This is not a Pulse/XCMG file.`);
    return { ok: true, claim: refresh(claim), message: `Status set to ${next}. OEM was not contacted.` };
  }

  function decide(id, decision, note = "") {
    const claim = claims.get(String(id));
    if (!claim) return { ok: false, error: "not_found", message: "EXAMPLE / mock claim not found." };
    if (!["approve", "hold", "customer_pay"].includes(decision)) {
      return { ok: false, error: "bad_decision", message: "Use approve, hold, or customer_pay." };
    }
    claim.humanDecision = decision;
    claim.humanDecisionNote = String(note || "");
    if (decision === "customer_pay") {
      claim.gateA = "CUSTOMER PAY";
      claim.needsReview = true;
    } else if (decision === "hold") {
      claim.needsReview = true;
      claim.status = "needs_info";
    } else {
      claim.needsReview = false;
    }
    addActivity(
      claim,
      "Coverage Gate A",
      `Director ${decision.replace("_", " ")}. Paused before Pulse/OEM submit.`,
    );
    return {
      ok: true,
      claim: refresh(claim),
      message: "Decision recorded. TYM Pulse and XCMG were not filed.",
      oemFiled: false,
    };
  }

  function setOverride(id, enabled) {
    const claim = claims.get(String(id));
    if (!claim) return { ok: false, error: "not_found", message: "EXAMPLE / mock claim not found." };
    claim.submitOverride = Boolean(enabled);
    addActivity(
      claim,
      "Coverage Gate A",
      claim.submitOverride
        ? "Explicit submit-UI override set. Still does not file OEM."
        : "Submit-UI override cleared.",
    );
    return { ok: true, claim: refresh(claim) };
  }

  function ingestPacket(packet) {
    let data = packet;
    if (typeof packet === "string") {
      const text = packet.trim();
      if (!text) return { ok: false, error: "empty", message: "Paste a packet first." };
      try {
        data = JSON.parse(text);
      } catch {
        return {
          ok: false,
          error: "not_json",
          message: "Mock ingest accepts EXAMPLE JSON only. Live hub can take the shop packet text via POST /api/v1/packets.",
        };
      }
    }
    if (!data || typeof data !== "object") {
      return { ok: false, error: "bad_packet", message: "Packet was not an object." };
    }
    const id = String(data.id || data.claim_key || `ex-packet-${Date.now()}`);
    const raw = {
      ...data,
      id,
      claimKey: data.claim_key || data.claimKey || id,
      roNumber: data.ro_number || data.roNumber || "EXAMPLE-RO-PACKET",
      jobTitle: data.job_title || data.jobTitle || "EXAMPLE packet job",
      vin: data.vin || "EXAMPLE-PACKET-UNIT",
      store: data.store || "TURNER",
      oem: data.oem || "TYM",
      status: data.status || "needs_info",
      needsReview: true,
    };
    const claim = normalizeClaim(raw, { source: "mock" });
    addActivity(claim, "Intake", "EXAMPLE packet ingested on the fixture store.");
    claims.set(claim.id, claim);
    return { ok: true, created: 1, updated: 0, ro_number: claim.roNumber, claims: [claim] };
  }

  function activity() {
    return list()
      .flatMap((c) => c.activity || [])
      .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
  }

  return { list, get, saveCcc, saveStatus, decide, setOverride, ingestPacket, activity, mode: "mock" };
}
