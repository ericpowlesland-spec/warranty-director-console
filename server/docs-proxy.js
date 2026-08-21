import { createReadStream, existsSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";

export const DEFAULT_LOCAL_DOCS = "/workspace/lizzy-scraper/downloads";

export function localDocsRoot() {
  return process.env.LOCAL_DOCS_DIR || DEFAULT_LOCAL_DOCS;
}

export function safeSegment(value) {
  return basename(String(value || "").replace(/\\/g, "/"));
}

export function resolveLocalDoc(roNumber, filename) {
  const ro = safeSegment(roNumber);
  const file = safeSegment(filename);
  if (!ro || !file || file === "." || file === "..") return null;
  const root = localDocsRoot();
  const candidates = [
    join(root, `RO_${ro}`, file),
    join(root, `RO${ro}`, file),
    join(root, ro, file),
  ];
  for (const path of candidates) {
    try {
      if (existsSync(path) && statSync(path).isFile()) return path;
    } catch {
      /* ignore unreadable candidate */
    }
  }
  return null;
}

export function mimeFor(filename) {
  const ext = extname(filename).toLowerCase();
  return (
    {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".heic": "image/heic",
      ".pdf": "application/pdf",
      ".svg": "image/svg+xml",
    }[ext] || "application/octet-stream"
  );
}

export function sendLocalFile(res, path) {
  res.setHeader("Content-Type", mimeFor(path));
  res.setHeader("Cache-Control", "private, max-age=60");
  createReadStream(path).pipe(res);
}
