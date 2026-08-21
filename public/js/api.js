async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}) },
    ...options,
  });
  const json = await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
  if (!res.ok && json.ok !== false) json.ok = false;
  json._http = res.status;
  return json;
}

export const api = {
  health: () => request("/api/health"),
  meta: () => request("/api/meta"),
  claims: (params = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    const suffix = q.toString() ? `?${q}` : "";
    return request(`/api/claims${suffix}`);
  },
  claim: (id) => request(`/api/claims/${encodeURIComponent(id)}`),
  saveCcc: (id, ccc) => request(`/api/claims/${id}/ccc`, { method: "POST", body: JSON.stringify(ccc) }),
  saveStatus: (id, status) =>
    request(`/api/claims/${id}/status`, { method: "POST", body: JSON.stringify({ status }) }),
  decide: (id, decision, note) =>
    request(`/api/claims/${id}/decision`, { method: "POST", body: JSON.stringify({ decision, note }) }),
  override: (id, enabled) =>
    request(`/api/claims/${id}/override`, { method: "POST", body: JSON.stringify({ enabled }) }),
  activity: () => request("/api/activity"),
  packet: (packet) => request("/api/packets", { method: "POST", body: JSON.stringify({ packet }) }),
};
