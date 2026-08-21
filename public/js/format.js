export const GATE_A_CLASS = {
  "CUSTOMER PAY": "pay",
  "PROBABLY CUSTOMER PAY": "maybe-pay",
  QUESTIONABLE: "question",
  "PROBABLY ELIGIBLE": "maybe-ok",
  ELIGIBLE: "ok",
};

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function money(n) {
  return `$${(Number(n) || 0).toFixed(2)}`;
}

export function gateTag(label) {
  const cls = GATE_A_CLASS[label] || "slate";
  return `<span class="tag ${cls}">${esc(label)}</span>`;
}

export function statusTag(status) {
  return `<span class="tag ${status === "submitted" ? "info" : "slate"}">${esc(status || "needs_info")}</span>`;
}

export function readyMeter(score) {
  const n = Number(score) || 0;
  const color = n >= 80 ? "var(--green)" : n >= 60 ? "var(--amber)" : "var(--red)";
  return `<div class="ready"><div class="ready-bar"><i style="width:${n}%;background:${color}"></i></div><span class="ready-n">${n}/100</span></div>`;
}

export function formatNy(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return esc(iso);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} ET`;
}

export function nowNy() {
  return formatNy(new Date().toISOString());
}

export function isPay(gateA) {
  return gateA === "CUSTOMER PAY" || gateA === "PROBABLY CUSTOMER PAY";
}

export function lineTotal(lines, hoursKey, rateKey) {
  return (lines || []).reduce((sum, row) => {
    if (hoursKey) return sum + (Number(row[hoursKey]) || 0) * (Number(row[rateKey]) || 0);
    return sum + (Number(row.qty) || 0) * (Number(row.cost) || 0);
  }, 0);
}
