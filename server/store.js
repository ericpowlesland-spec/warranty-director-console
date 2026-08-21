import { cccLimitIssues, computeGateB, computeGateC, submitUiAllowed } from "./gates.js";
import { createHubAdapter, hubConfig } from "./hub.js";
import { createMockStore } from "./mock.js";
import { normalizeClaim } from "./normalize.js";

function decorate(claim) {
  if (!claim) return null;
  const next = { ...claim };
  next.gateC = next.gateC?.total != null ? next.gateC : computeGateC(next);
  next.gateB = Array.isArray(next.gateB) && next.gateB.length ? next.gateB : computeGateB(next);
  next.submitUi = submitUiAllowed(next);
  next.oemSubmit = {
    enabled: false,
    filed: false,
    label: "This console does not file TYM Pulse or XCMG claims.",
  };
  return next;
}

export function createStore() {
  const mock = createMockStore();
  const hub = createHubAdapter();
  const cfg = hubConfig();
  const overlay = new Map();

  function applyOverlay(claim) {
    if (!claim) return null;
    const extra = overlay.get(String(claim.id));
    return extra ? { ...claim, ...extra, id: claim.id } : claim;
  }

  function writeOverlay(id, patch) {
    const prev = overlay.get(String(id)) || {};
    overlay.set(String(id), { ...prev, ...patch });
  }

  async function withSource(liveFn, mockFn) {
    if (!cfg.configured) {
      return { source: "mock", reason: "HUB_API_KEY not set", data: await mockFn() };
    }
    try {
      return { source: "live", reason: null, data: await liveFn() };
    } catch (err) {
      if (!cfg.fallback) throw err;
      return {
        source: "mock",
        reason: err.message || "Hub call failed; using EXAMPLE fixtures.",
        data: await mockFn(),
      };
    }
  }

  return {
    async list() {
      const result = await withSource(
        async () => (await hub.list()).map((c) => decorate(applyOverlay(c))),
        async () => mock.list().map((c) => decorate(applyOverlay(c))),
      );
      return result;
    },
    async get(id) {
      const result = await withSource(
        async () => decorate(applyOverlay(await hub.get(id))),
        async () => decorate(applyOverlay(mock.get(id))),
      );
      return result;
    },
    async saveCcc(id, ccc) {
      const issues = cccLimitIssues(ccc, "TYM");
      if (issues.length) {
        return { ok: false, error: "ccc_rejected", message: issues[0], issues, source: "local-guard" };
      }
      if (!cfg.configured) {
        const out = mock.saveCcc(id, ccc);
        return { ...out, claim: decorate(out.claim), source: "mock" };
      }
      try {
        const out = await hub.saveCcc(id, ccc);
        return { ...out, claim: decorate(out.claim || normalizeClaim({ id, ccc }, { source: "hub" })), source: "live" };
      } catch (err) {
        if (!cfg.fallback) throw err;
        const out = mock.saveCcc(id, ccc);
        return { ...out, claim: decorate(out.claim), source: "mock", reason: err.message };
      }
    },
    async saveStatus(id, status) {
      const next = status === "submitted" ? "submitted" : "needs_info";
      if (!cfg.configured) {
        const out = mock.saveStatus(id, next);
        return { ...out, claim: decorate(out.claim), source: "mock" };
      }
      try {
        const out = await hub.saveStatus(id, next);
        return { ...out, claim: decorate(out.claim), source: "live" };
      } catch (err) {
        if (!cfg.fallback) throw err;
        const out = mock.saveStatus(id, next);
        return { ...out, claim: decorate(out.claim), source: "mock", reason: err.message };
      }
    },
    async decide(id, decision, note) {
      // Human pause lives here. Never forwarded to Pulse/XCMG.
      const existing = await this.get(id);
      if (!existing.data) {
        const out = mock.decide(id, decision, note);
        return { ...out, claim: decorate(out.claim), source: "mock", oemFiled: false };
      }
      const patch = {
        humanDecision: decision,
        humanDecisionNote: String(note || ""),
        needsReview: decision !== "approve",
      };
      if (decision === "customer_pay") patch.gateA = "CUSTOMER PAY";
      if (decision === "hold") patch.status = "needs_info";
      writeOverlay(id, patch);
      if (cfg.configured && decision === "hold") {
        try {
          await hub.saveStatus(id, "needs_info");
        } catch {
          /* hub status is best-effort */
        }
      }
      const mockOut = mock.get(id) ? mock.decide(id, decision, note) : { ok: true };
      const latest = decorate(applyOverlay(existing.data));
      return {
        ok: Boolean(mockOut.ok),
        claim: decorate({ ...latest, ...patch }),
        source: cfg.configured ? "mixed" : "mock",
        oemFiled: false,
        message: "Decision recorded. TYM Pulse and XCMG were not filed.",
      };
    },
    async setOverride(id, enabled) {
      writeOverlay(id, { submitOverride: Boolean(enabled) });
      if (mock.get(id)) mock.setOverride(id, enabled);
      const existing = await this.get(id);
      return {
        ok: Boolean(existing.data),
        claim: existing.data,
        source: "local-overlay",
      };
    },
    async ingestPacket(packet) {
      if (!cfg.configured) {
        const out = mock.ingestPacket(packet);
        return { ...out, source: "mock" };
      }
      try {
        const out = await hub.ingestPacket(packet);
        return { ...out, source: "live" };
      } catch (err) {
        if (!cfg.fallback) throw err;
        const out = mock.ingestPacket(packet);
        return { ...out, source: "mock", reason: err.message };
      }
    },
    async activity() {
      const listed = await this.list();
      const events = (listed.data || [])
        .flatMap((c) => (c.activity || []).map((e) => ({ ...e, claimId: e.claimId || c.id, roNumber: c.roNumber, jobTitle: c.jobTitle, store: c.store })))
        .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
      return { source: listed.source, reason: listed.reason, data: events };
    },
  };
}
