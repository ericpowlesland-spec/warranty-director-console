import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const IDENTITY = {
  UNIT_ID: "VIN",
  UNITID: "VIN",
  VIN: "VIN",
  SERIAL: "VIN",
  HOURS: "hours",
  HOUR: "hours",
  HOUR_METER: "hours",
  WHOLE_MACHINE: "unit",
  WHOLEMACHINE: "unit",
};

const JOB = {
  FAILURE_LOCATION: "in-situ",
  IN_SITU: "in-situ",
  INSITU: "in-situ",
  CLOSE_UP: "close-up",
  CLOSEUP: "close-up",
  PART_OFF: "part-off",
  PARTOFF: "part-off",
  AFTER_REPAIR: "after-repair",
  AFTERREPAIR: "after-repair",
};

const IDENTITY_ROLES = new Set(["VIN", "hours", "unit"]);

const cache = new Map();

export function photoSortDir() {
  return process.env.PHOTO_SORT_DIR || "/workspace/lizzy-scraper/photo_sort";
}

export function fileKey(name) {
  return basename(String(name || "").replace(/\\/g, "/")).toLowerCase();
}

export function normToken(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

export function mapAssignmentToken(value) {
  const key = normToken(value);
  if (!key || key === "PHOTO") return "";
  return IDENTITY[key] || JOB[key] || "";
}

function auditorRoles(auditor) {
  const roles = [];
  const list = Array.isArray(auditor) ? auditor : auditor && typeof auditor === "object" ? [auditor] : [];
  for (const item of list) {
    if (typeof item === "string") {
      const role = JOB[normToken(item)];
      if (role) roles.push(role);
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const named = item.tag || item.code || item.name || item.role || item.check || item.key;
    if (named) {
      const role = JOB[normToken(named)];
      if (role) roles.push(role);
    }
    for (const [k, v] of Object.entries(item)) {
      if (!v) continue;
      const role = JOB[normToken(k)];
      if (role) roles.push(role);
    }
  }
  return roles;
}

/** Identity (VIN / hours / unit) wins over auditor close-up. */
export function roleFromSortEntry(entry) {
  if (!entry) return "";
  const fromAssign = mapAssignmentToken(entry.assignment);
  if (IDENTITY_ROLES.has(fromAssign)) return fromAssign;
  const fromAud = auditorRoles(entry.auditor);
  if (fromAssign) return fromAssign;
  return fromAud[0] || "";
}

export function indexPhotoSort(payload) {
  const byFile = new Map();
  if (!payload) return byFile;
  const rows = Array.isArray(payload.assignments)
    ? payload.assignments
    : Array.isArray(payload)
      ? payload
      : [];
  for (const row of rows) {
    if (!row) continue;
    const key = fileKey(row.file || row.filename || row.name);
    if (!key) continue;
    byFile.set(key, row);
  }
  return byFile;
}

export function lookupPhotoSort(index, filename) {
  if (!index) return null;
  const key = fileKey(filename);
  if (index.has(key)) return index.get(key);
  const stem = key.replace(/\.[^.]+$/, "");
  for (const [name, row] of index.entries()) {
    if (name.replace(/\.[^.]+$/, "") === stem) return row;
  }
  return null;
}

function readSortFile(roNumber) {
  const ro = String(roNumber || "").replace(/[^A-Za-z0-9._-]/g, "");
  if (!ro) return null;
  const dir = photoSortDir();
  const candidates = [join(dir, `${ro}.json`), join(dir, `RO_${ro}.json`)];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    try {
      return JSON.parse(readFileSync(path, "utf8"));
    } catch {
      return null;
    }
  }
  return null;
}

export function loadPhotoSortIndex(roNumber, injected) {
  if (injected) return indexPhotoSort(injected);
  const ro = String(roNumber || "");
  if (cache.has(ro)) return cache.get(ro);
  const index = indexPhotoSort(readSortFile(ro));
  cache.set(ro, index);
  return index;
}

export function clearPhotoSortCache() {
  cache.clear();
}

export function roleForDocument(filename, index, raw = {}) {
  const entry = lookupPhotoSort(index, filename) || lookupPhotoSort(index, raw.file);
  const overlay = roleFromSortEntry(entry);
  if (overlay) return overlay;
  const direct = mapAssignmentToken(raw.assignment);
  if (direct) return direct;
  return "";
}
