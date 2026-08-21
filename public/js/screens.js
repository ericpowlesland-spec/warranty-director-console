import { esc, formatNy, gateTag, isPay, lineTotal, money, readyMeter, statusTag } from "./format.js";

const PHOTO_ROLES = ["VIN", "hours", "unit", "in-situ", "close-up", "part-off", "after-repair"];
const GATE_C_LABELS = [
  ["identity", "Identity (VIN / hours / unit)", 20],
  ["complaint", "Complaint", 20],
  ["cause", "Cause", 20],
  ["correction", "Correction", 15],
  ["photos", "Job photos", 10],
  ["partsLabor", "Parts & labor", 10],
  ["consistency", "CIR consistency", 10],
];

export function toast(msg, isError) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " err" : "");
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

function empty(title, body) {
  return `<div class="panel"><div class="empty"><h3>${esc(title)}</h3><p>${esc(body)}</p></div></div>`;
}

function rail(claims, store) {
  const locs = ["TURNER", "ORONO", "CARIBOU", "HOULTON"];
  return `<div class="rail">${locs
    .map((loc) => {
      const n = claims.filter((c) => c.store === loc).length;
      return `<a class="rail-item ${store === loc ? "on" : ""}" href="#/queue?store=${loc}">
        <div class="rail-name">${loc}</div>
        <div class="rail-count">${n}</div>
      </a>`;
    })
    .join("")}</div>`;
}

function pipeline(claims, gateA) {
  const buckets = ["CUSTOMER PAY", "PROBABLY CUSTOMER PAY", "QUESTIONABLE", "PROBABLY ELIGIBLE", "ELIGIBLE"];
  return `<div class="pipeline">${buckets
    .map((label) => {
      const n = claims.filter((c) => c.gateA === label).length;
      return `<a class="pipe ${gateA === label ? "on" : ""}" href="#/queue?gateA=${encodeURIComponent(label)}">
        <div class="pipe-label">${esc(label)}</div>
        <div class="pipe-n">${n}</div>
      </a>`;
    })
    .join("")}</div>`;
}

export function renderQueue(state) {
  const all = state.claims || [];
  const { store, oem, q, gateA } = state.filters || {};
  const payPinned = all.filter((c) => isPay(c.gateA));
  let rows = all.slice();
  if (gateA) rows = rows.filter((c) => c.gateA === gateA || isPay(c.gateA));
  const review = rows.filter((c) => c.needsReview);
  return `
    ${rail(all, store)}
    ${pipeline(all, gateA)}
    <div class="panel">
      <div class="panel-head">
        <h2>Morning queue</h2>
        <span class="muted">${review.length} to review · ${payPinned.length} customer-pay pinned</span>
        <span class="spacer"></span>
        <a class="btn sm" href="#/queue">Clear filters</a>
      </div>
      <div class="filters">
        <input class="search" id="qSearch" placeholder="RO, job, VIN…" value="${esc(q || "")}">
        <select id="qOem">
          <option value="">All OEM</option>
          <option ${oem === "TYM" ? "selected" : ""}>TYM</option>
          <option ${oem === "XCMG" ? "selected" : ""}>XCMG</option>
        </select>
        <span class="hint">Sorted Gate A then Gate C. Customer-pay never hides.</span>
      </div>
      ${payPinned.length ? `<div class="pin-note">Customer-pay calls stay on this board even when a filter would drop them.</div>` : ""}
      <div class="panel-body flush">
        ${
          rows.length
            ? `<table class="grid" id="claimsTable">
          <thead><tr>
            <th>Gate A</th><th>Gate C</th><th>RO / job</th><th>Store</th><th>OEM</th><th>Hours</th><th>Status</th><th>Review</th>
          </tr></thead>
          <tbody>
            ${rows
              .map(
                (c) => `<tr class="clickable" data-href="#/claim/${esc(c.id)}">
              <td>${gateTag(c.gateA)}</td>
              <td>${readyMeter(c.gateC?.total)}</td>
              <td>
                <div class="job-title">${esc(c.jobTitle)}</div>
                <div class="job-sub mono">${esc(c.roNumber)}${c.model ? " · " + esc(c.model) : ""}${c.jobNumber ? " · " + esc(c.jobNumber) : ""} · ${esc(c.vin || "—")}</div>
              </td>
              <td>${esc(c.store)}</td>
              <td><span class="mfg" data-m="${esc(c.oem)}">${esc(c.oem)}</span></td>
              <td class="mono">${esc(c.hours)}</td>
              <td>${statusTag(c.status)}</td>
              <td>${c.needsReview ? '<span class="tag question">Review</span>' : '<span class="muted">—</span>'}</td>
            </tr>`,
              )
              .join("")}
          </tbody>
        </table>`
            : `<div class="empty"><h3>No claims in this slice</h3><p>Fixtures or hub list is empty for the current filter.</p></div>`
        }
      </div>
    </div>`;
}

function photoSlot(photo, role) {
  if (!photo) {
    return `<div class="photo-slot empty">No ${esc(role)}</div>`;
  }
  const img = photo.preview
    ? `<img src="${esc(photo.preview)}" alt="${esc(photo.caption)}" onerror="this.style.display='none'">`
    : `<div class="empty" style="height:88px;padding:20px 8px">${esc(photo.filename || "No file")}</div>`;
  return `<div class="photo-slot">
    ${img}
    <div class="meta">
      <div class="role">${esc(photo.role)}${photo.sharedIdentity ? " · shared" : ""}</div>
      <div>${esc(photo.caption)}</div>
    </div>
  </div>`;
}

function photoDetail(photos) {
  return (photos || [])
    .map((p) => {
      const s = (p.strengths || []).map((x) => `<li>${esc(x)}</li>`).join("");
      const w = (p.weaknesses || []).map((x) => `<li>${esc(x)}</li>`).join("");
      return `<div class="panel-body" style="border-top:1px solid var(--border-soft)">
        <div class="mono muted">${esc(p.role)} · ${esc(p.filename)}</div>
        <div>${esc(p.caption)}</div>
        ${s ? `<div class="hint">Strengths</div><ul class="list">${s}</ul>` : ""}
        ${w ? `<div class="hint">Weaknesses</div><ul class="list bad">${w}</ul>` : ""}
      </div>`;
    })
    .join("");
}

export function renderClaim(state) {
  const claim = state.claim;
  if (!claim) return empty("Pick a claim", "Open Morning and click a row. Workstation is one job.");
  const shared = (state.sharedIdentity || claim.photos || []).filter((p) => p.sharedIdentity);
  const uniqueShared = [];
  const seen = new Set();
  for (const p of shared) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    uniqueShared.push(p);
  }
  const partsMoney = lineTotal(claim.parts);
  const laborMoney = lineTotal(claim.labor, "hours", "rate");
  const caps = { complaint: 255, cause: 2000, correction: 255 };
  const siblings = (state.siblingJobs || [])
    .map((j) => `<a class="btn sm" href="#/claim/${esc(j.id)}">${esc(j.jobTitle)}</a>`)
    .join(" ");
  return `
    <div class="claim-head">
      <div style="flex:1;min-width:280px">
        <h1>${esc(claim.jobTitle)}</h1>
        <div class="claim-key">${esc(claim.roNumber)} · ${esc(claim.claimKey)} · ${esc(claim.vin)}</div>
        <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
          ${gateTag(claim.gateA)} ${statusTag(claim.status)} ${readyMeter(claim.gateC?.total)}
          <span class="mfg" data-m="${esc(claim.oem)}">${esc(claim.oem)}</span>
          <span class="tag slate">${esc(claim.store)}</span>
        </div>
      </div>
      <dl class="kv" style="min-width:280px">
        <dt>Hours</dt><dd class="mono">${esc(claim.hours)}</dd>
        <dt>Model</dt><dd class="mono">${esc(claim.model || "—")}</dd>
        <dt>Job</dt><dd class="mono">${esc(claim.jobNumber || "—")}</dd>
        <dt>Decision</dt><dd>${esc(claim.humanDecision || "—")}</dd>
        <dt>Source</dt><dd class="mono">${esc(claim.source || state.source || "—")}</dd>
      </dl>
    </div>
    ${siblings ? `<div class="hint" style="margin:-6px 0 12px">Jobs on this RO: ${siblings}</div>` : ""}
    <div class="cols">
      <div>
        <div class="panel">
          <div class="panel-head"><h2>Live CCC</h2><span class="muted">TYM caps 255 / 2000 / 255 · flags stay out</span></div>
          <div class="panel-body">
            ${["complaint", "cause", "correction"]
              .map((field) => {
                const val = claim.ccc?.[field] || "";
                const cap = caps[field];
                return `<div class="ccc-field">
                  <div class="ccc-label">${field}<span class="ccc-count ${val.length > cap ? "over" : ""}" data-for="${field}">${val.length}/${cap}</span></div>
                  <textarea class="ccc-input" name="${field}" data-cap="${cap}" rows="${field === "cause" ? 6 : 3}">${esc(val)}</textarea>
                </div>`;
              })
              .join("")}
            <div class="actions">
              <button class="btn primary" id="saveCcc" data-id="${esc(claim.id)}">Save CCC to hub/fixture</button>
              <span class="hint">Does not file Pulse/XCMG.</span>
            </div>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Tech notes</h2></div>
          <div class="panel-body"><div style="white-space:pre-wrap">${esc(claim.techNotes || "—")}</div></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Parts</h2><span class="spacer money">${money(partsMoney)}</span></div>
          <div class="panel-body flush">
            <table class="grid"><thead><tr><th>Part</th><th>Desc</th><th>Qty</th><th>Cost</th></tr></thead>
            <tbody>${(claim.parts || [])
              .map(
                (p) => `<tr><td class="mono">${esc(p.partNo)}</td><td>${esc(p.description)}</td><td class="mono">${esc(p.qty)}</td><td class="mono">${money(p.cost)}</td></tr>`,
              )
              .join("") || `<tr><td colspan="4" class="muted">No parts on this job.</td></tr>`}</tbody></table>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Labor</h2><span class="spacer money">${money(laborMoney)}</span></div>
          <div class="panel-body flush">
            <table class="grid"><thead><tr><th>Op</th><th>Desc</th><th>Hours</th><th>Rate</th></tr></thead>
            <tbody>${(claim.labor || [])
              .map(
                (p) => `<tr><td class="mono">${esc(p.opCode)}</td><td>${esc(p.description)}</td><td class="mono">${esc(p.hours)}</td><td class="mono">${money(p.rate)}</td></tr>`,
              )
              .join("") || `<tr><td colspan="4" class="muted">No labor punches on this job.</td></tr>`}</tbody></table>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Hub status</h2></div>
          <div class="panel-body">
            <div class="actions">
              <select id="statusSelect">
                <option value="needs_info" ${claim.status === "needs_info" ? "selected" : ""}>needs_info</option>
                <option value="submitted" ${claim.status === "submitted" ? "selected" : ""}>submitted</option>
              </select>
              <button class="btn" id="saveStatus" data-id="${esc(claim.id)}">Set hub status</button>
            </div>
            <p class="hint">submitted means the hub record is marked submitted — not that this console filed OEM.</p>
          </div>
        </div>
      </div>
      <div>
        <div class="panel">
          <div class="panel-head"><h2>Master Claim Record</h2></div>
          <div class="panel-body">
            <dl class="kv">
              <dt>Customer</dt><dd>${esc(claim.master?.customerLabel || "—")}</dd>
              <dt>Fail date</dt><dd class="mono">${esc(claim.master?.dateOfFailure || "—")}</dd>
              <dt>Repair</dt><dd class="mono">${esc(claim.master?.dateOfRepair || "—")}</dd>
              <dt>Causal</dt><dd class="mono">${esc(claim.master?.causalPart || "—")}</dd>
              <dt>Type</dt><dd>${esc(claim.master?.warrantyType || "—")}</dd>
              <dt>Auth</dt><dd>${esc(claim.master?.authorization || "—")}</dd>
            </dl>
          </div>
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Evidence</h2></div>
          <div class="panel-body">
            <div class="hint">Proven facts</div>
            <ul class="list">${(claim.evidence?.proven_facts || []).map((x) => `<li>${esc(x)}</li>`).join("") || "<li class='muted'>None recorded</li>"}</ul>
            <div class="hint" style="margin-top:10px">Unsupported statements</div>
            <ul class="list bad">${(claim.evidence?.unsupported_statements || []).map((x) => `<li>${esc(x)}</li>`).join("") || "<li class='muted'>None recorded</li>"}</ul>
          </div>
        </div>
        ${(claim.flags || []).length ? `<div class="panel"><div class="panel-head"><h2>Flags (not in CCC)</h2></div>${claim.flags
          .map(
            (f) => `<div class="flag ${esc(f.severity)}"><div class="flag-mark"></div><div><div class="tag ${f.severity === "block" ? "pay" : "question"}">${esc(f.severity)} · ${esc(f.category)}</div><div>${esc(f.message)}</div></div></div>`,
          )
          .join("")}</div>` : ""}
        <div class="panel">
          <div class="panel-head"><h2>Shared identity · ${esc(claim.roNumber)}</h2></div>
          <div class="panel-body">
            <p class="hint">VIN, hour meter, whole unit — shown on every job of this RO.</p>
            <div class="identity-strip">${uniqueShared.map((p) => photoSlot(p, p.role)).join("") || "<span class='muted'>No identity photos</span>"}</div>
          </div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Photo assignment map</h2></div>
      <div class="panel-body">
        <div class="photo-map">
          ${PHOTO_ROLES.map((role) => photoSlot((claim.photos || []).find((p) => p.role === role), role)).join("")}
        </div>
      </div>
      ${photoDetail(claim.photos)}
    </div>
    <div class="actions" style="margin-bottom:20px">
      <a class="btn" href="#/gates/${esc(claim.id)}">Open gates</a>
      <a class="btn primary" href="#/approval/${esc(claim.id)}">Human approval</a>
    </div>`;
}

export function renderActivity(state) {
  const events = state.events || [];
  return `<div class="panel">
    <div class="panel-head"><h2>Agent activity</h2><span class="muted">America/New_York</span></div>
    <div class="feed">
      ${
        events.length
          ? events
              .map(
                (e) => `<div class="event">
            <div class="when">${esc(formatNy(e.timestamp))}</div>
            <div><span class="tag info">${esc(e.specialist)}</span></div>
            <div>
              <div>${esc(e.summary)}</div>
              <div class="job-sub"><a href="#/claim/${esc(e.claimId)}">${esc(e.roNumber || e.claimId)} · ${esc(e.jobTitle || "")}</a> · ${esc(e.store || "")}</div>
            </div>
          </div>`,
              )
              .join("")
          : `<div class="empty"><h3>No specialist updates</h3><p>Intake, Gate A, CCC Writer, Photo Auditor, and CIR write here.</p></div>`
      }
    </div>
  </div>`;
}

function gateCBlock(claim) {
  const c = claim.gateC || {};
  return `
    <div class="score-total">${esc(c.total ?? 0)}<span class="muted"> / 100</span></div>
    ${GATE_C_LABELS.map(([key, label, max]) => {
      const n = Number(c[key]) || 0;
      const pct = Math.round((n / max) * 100);
      return `<div class="score-row"><div class="hint">${esc(label)}</div><div class="score-bar"><i style="width:${pct}%"></i></div><div class="mono">${n}/${max}</div></div>`;
    }).join("")}`;
}

export function renderGates(state) {
  const claim = state.claim;
  if (!claim) return empty("Pick a claim", "Gates A / B / C are per job. Open one from Morning.");
  const submit = claim.submitUi || {};
  const items = claim.gateB || [];
  return `
    <div class="claim-head">
      <div>
        <h1>Gates · ${esc(claim.jobTitle)}</h1>
        <div class="claim-key">${esc(claim.roNumber)} · ${esc(claim.vin)}</div>
      </div>
      <div>${gateTag(claim.gateA)} ${readyMeter(claim.gateC?.total)}</div>
    </div>
    <div class="cols-3">
      <div class="panel">
        <div class="panel-head"><h2>Gate A · eligibility</h2></div>
        <div class="panel-body">
          <div style="margin-bottom:8px">${gateTag(claim.gateA)}</div>
          <p>${esc(claim.gateARationale || "No rationale on this record.")}</p>
          ${isPay(claim.gateA) ? `<div class="block-box">Customer-pay call. Do not file Pulse/XCMG.</div>` : ""}
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Gate C · 20/20/20/15/10/10/10 → /100</h2></div>
        <div class="panel-body">${gateCBlock(claim)}</div>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Submit UI lock</h2></div>
        <div class="panel-body">
          ${
            submit.allowed
              ? `<div class="pause">${esc(submit.reason)} Pause still applies — no OEM file from this screen.</div>`
              : `<div class="block-box">${esc(submit.reason)}</div>`
          }
          <label class="hint"><input type="checkbox" id="overrideBox" data-id="${esc(claim.id)}" ${claim.submitOverride ? "checked" : ""}> Explicit override flag</label>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Gate B · evidence checklist</h2></div>
      <div class="panel-body flush">
        <table class="grid gateb"><thead><tr><th>Result</th><th>Check</th><th>Note</th></tr></thead>
        <tbody>
          ${items
            .map((item) => {
              const cls = item.result === "PASS" ? "ok-text" : item.result === "WARN" ? "warn-text" : "bad-text";
              return `<tr><td class="${cls} mono">${esc(item.result)}</td><td>${esc(item.label)}</td><td class="muted">${esc(item.note)}</td></tr>`;
            })
            .join("")}
        </tbody></table>
      </div>
    </div>
    <a class="btn primary" href="#/approval/${esc(claim.id)}">Continue to human approval</a>`;
}

export function renderApproval(state) {
  const claim = state.claim;
  if (!claim) return empty("Pick a claim", "Approval is one job. Nothing here files Pulse or XCMG.");
  const submit = claim.submitUi || {};
  return `
    <div class="claim-head">
      <div>
        <h1>Human approval · ${esc(claim.jobTitle)}</h1>
        <div class="claim-key">${esc(claim.roNumber)} · ${esc(claim.store)} · ${esc(claim.oem)}</div>
      </div>
      <div>${gateTag(claim.gateA)} ${statusTag(claim.status)} ${readyMeter(claim.gateC?.total)}</div>
    </div>
    <div class="pause">
      Pause before Pulse / OEM submit. Approve, hold, or mark customer-pay here.
      The OEM desk files by hand. This console will not auto-submit TYM Pulse or XCMG.
    </div>
    ${!submit.allowed ? `<div class="block-box">Submit control locked. ${esc(submit.reason)}</div>` : ""}
    <div class="panel">
      <div class="panel-head"><h2>Director decision</h2></div>
      <div class="panel-body">
        <textarea id="decisionNote" rows="3" placeholder="Note for the OEM desk (not written into CCC)">${esc(claim.humanDecisionNote || "")}</textarea>
        <div class="actions" style="margin-top:10px">
          <button class="btn go" data-decision="approve" data-id="${esc(claim.id)}">Approve</button>
          <button class="btn warn" data-decision="hold" data-id="${esc(claim.id)}">Hold</button>
          <button class="btn danger" data-decision="customer_pay" data-id="${esc(claim.id)}">Customer pay</button>
        </div>
        <p class="hint">Current: ${esc(claim.humanDecision || "none")}.</p>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h2>Release to OEM desk</h2></div>
      <div class="panel-body">
        <p>This is the pause. If Gate C is under 80/100 the control stays blocked unless the override flag is on.</p>
        <button class="btn primary" id="oemDesk" data-id="${esc(claim.id)}" ${submit.allowed ? "" : "disabled"}>
          Mark ready for OEM desk (does not file)
        </button>
        <p class="hint">There is no hidden Pulse/XCMG submit behind this button. POST /api/oem/submit returns 403.</p>
      </div>
    </div>`;
}

export function bindQueue(root, onFilter) {
  const search = root.querySelector("#qSearch");
  const oem = root.querySelector("#qOem");
  const go = () => onFilter({ q: search?.value || "", oem: oem?.value || "" });
  search?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") go();
  });
  oem?.addEventListener("change", go);
  root.querySelectorAll("tr.clickable").forEach((row) => {
    row.addEventListener("click", (e) => {
      if (e.target.closest("a,button")) return;
      location.hash = row.dataset.href.replace("#", "");
    });
  });
}

export function bindCcc(root, api, reload) {
  root.querySelectorAll(".ccc-input").forEach((ta) => {
    const cap = Number(ta.dataset.cap) || 255;
    const counter = root.querySelector(`.ccc-count[data-for="${ta.name}"]`);
    const update = () => {
      if (!counter) return;
      counter.textContent = `${ta.value.length}/${cap}`;
      counter.classList.toggle("over", ta.value.length > cap);
    };
    ta.addEventListener("input", update);
  });
  root.querySelector("#saveCcc")?.addEventListener("click", async (e) => {
    const id = e.currentTarget.dataset.id;
    const ccc = {};
    root.querySelectorAll(".ccc-input").forEach((ta) => {
      ccc[ta.name] = ta.value;
    });
    const out = await api.saveCcc(id, ccc);
    toast(out.message || (out.ok ? "Saved." : "CCC rejected."), !out.ok);
    if (out.ok) reload();
  });
  root.querySelector("#saveStatus")?.addEventListener("click", async (e) => {
    const id = e.currentTarget.dataset.id;
    const status = root.querySelector("#statusSelect")?.value;
    const out = await api.saveStatus(id, status);
    toast(out.message || (out.ok ? "Status set." : "Failed."), !out.ok);
    if (out.ok) reload();
  });
}

export function bindGates(root, api, reload) {
  root.querySelector("#overrideBox")?.addEventListener("change", async (e) => {
    const out = await api.override(e.currentTarget.dataset.id, e.currentTarget.checked);
    toast(out.ok ? "Override updated. Still does not file OEM." : out.message || "Failed.", !out.ok);
    if (out.ok) reload();
  });
}

export function bindApproval(root, api, reload) {
  root.querySelectorAll("[data-decision]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const note = root.querySelector("#decisionNote")?.value || "";
      const out = await api.decide(btn.dataset.id, btn.dataset.decision, note);
      toast(out.message || "Recorded.", !out.ok);
      if (out.ok) reload();
    });
  });
  root.querySelector("#oemDesk")?.addEventListener("click", async () => {
    const blocked = await fetch("/api/oem/submit", { method: "POST" }).then((r) => r.json());
    toast(blocked.message || "OEM submit is disabled.", true);
  });
}
