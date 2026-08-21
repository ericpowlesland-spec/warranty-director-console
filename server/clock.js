import { CLOCK_TZ } from "./constants.js";

export function formatNy(iso, withSeconds = true) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const opts = {
    timeZone: CLOCK_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  };
  if (withSeconds) opts.second = "2-digit";
  const parts = new Intl.DateTimeFormat("en-US", opts).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}${
    withSeconds ? `:${get("second")}` : ""
  } ET`;
}

export function nowIso() {
  return new Date().toISOString();
}
