import { api } from "./api.js";
import { nowNy } from "./format.js";
import {
  bindApproval,
  bindCcc,
  bindGates,
  bindQueue,
  renderActivity,
  renderApproval,
  renderClaim,
  renderGates,
  renderQueue,
} from "./screens.js";

const app = document.getElementById("app");
const sourcePill = document.getElementById("sourcePill");
const clockNy = document.getElementById("clockNy");

const state = {
  screen: "queue",
  claimId: "",
  claims: [],
  claim: null,
  sharedIdentity: [],
  siblingJobs: [],
  events: [],
  source: "mock",
  reason: "",
  filters: { store: "", oem: "", q: "", gateA: "" },
};

function parseHash() {
  const raw = location.hash.replace(/^#/, "") || "/queue";
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query);
  const screen = parts[0] || "queue";
  const claimId = parts[1] || "";
  const filters = {
    store: params.get("store") || "",
    oem: params.get("oem") || "",
    q: params.get("q") || "",
    gateA: params.get("gateA") || "",
  };
  return { screen, claimId, filters };
}

function setSource(source, reason) {
  state.source = source || "mock";
  state.reason = reason || "";
  sourcePill.textContent = state.source === "live" ? "LIVE HUB" : "FIXTURE";
  sourcePill.className = "env-pill " + (state.source === "live" ? "live" : "mock");
  sourcePill.title = state.reason || "";
}

function markNav(screen) {
  document.querySelectorAll("#topnav a").forEach((a) => {
    a.classList.toggle("on", a.dataset.screen === screen);
  });
}

async function loadList() {
  const out = await api.claims({
    store: state.filters.store,
    oem: state.filters.oem,
    q: state.filters.q,
  });
  state.claims = out.claims || [];
  setSource(out.source, out.reason);
}

async function loadClaim(id) {
  if (!id) {
    state.claim = state.claims[0] || null;
    state.claimId = state.claim?.id || "";
    if (!state.claimId) return;
    id = state.claimId;
  }
  const out = await api.claim(id);
  state.claim = out.claim || null;
  state.sharedIdentity = out.sharedIdentity || [];
  state.siblingJobs = out.siblingJobs || [];
  state.claimId = state.claim?.id || id;
  setSource(out.source, out.reason);
}

async function render() {
  const parsed = parseHash();
  state.screen = parsed.screen;
  state.filters = { ...state.filters, ...parsed.filters };
  if (parsed.claimId) state.claimId = parsed.claimId;
  markNav(["claim", "gates", "approval"].includes(state.screen) ? state.screen : state.screen);

  if (state.screen === "queue") {
    await loadList();
    app.innerHTML = renderQueue(state);
    bindQueue(app, (next) => {
      const q = new URLSearchParams();
      const store = state.filters.store;
      const gateA = state.filters.gateA;
      if (store) q.set("store", store);
      if (gateA) q.set("gateA", gateA);
      if (next.oem) q.set("oem", next.oem);
      if (next.q) q.set("q", next.q);
      location.hash = "/queue" + (q.toString() ? `?${q}` : "");
    });
    return;
  }

  if (state.screen === "activity") {
    const out = await api.activity();
    state.events = out.events || [];
    setSource(out.source, out.reason);
    app.innerHTML = renderActivity(state);
    return;
  }

  if (!state.claims.length) await loadList();
  await loadClaim(state.claimId);

  const reload = () => render();
  if (state.screen === "gates") {
    app.innerHTML = renderGates(state);
    bindGates(app, api, reload);
    return;
  }
  if (state.screen === "approval") {
    app.innerHTML = renderApproval(state);
    bindApproval(app, api, reload);
    return;
  }
  app.innerHTML = renderClaim(state);
  bindCcc(app, api, reload);
}

window.addEventListener("hashchange", () => {
  render().catch((err) => {
    app.innerHTML = `<div class="panel"><div class="empty"><h3>Console error</h3><p>${err.message}</p></div></div>`;
  });
});

setInterval(() => {
  clockNy.textContent = nowNy();
}, 1000);
clockNy.textContent = nowNy();

if (!location.hash) location.hash = "/queue";
else render();
