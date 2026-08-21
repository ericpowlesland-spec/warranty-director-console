# SR1 Warranty Director

Shop-floor console for Eric Powlesland / SR1 Equipment. This is the workstation that replaces the local Flask WARRANTY TOOL as the place to **watch claims and agent work**.

It is **not** a scraper. It **does not** auto-submit TYM Pulse or XCMG OEM claims. There is no mass-submit.

## What you get

Five screens on a dark 1280-wide shop PC UI (`SR1 / WARRANTY`):

1. **Morning / queue** — claims waiting review. Sorted Gate A (CUSTOMER PAY → ELIGIBLE) then Gate C /100. Customer-pay rows stay pinned; they are never hidden by a store/OEM/search filter.
2. **Claim workstation** — one job: RO, store, OEM, VIN, hours, title, live CCC, tech notes, parts, labor, hub status (`needs_info` / `submitted`). Master Claim Record. Evidence (`proven_facts` vs `unsupported_statements`). Photo assignment map (VIN, hours, unit, in-situ, close-up, part-off, after-repair) with strengths/weaknesses. Shared identity photos (VIN, hour meter, whole unit) on every job of that RO.
3. **Agent activity** — Coverage Gate A, CCC Writer, Photo Auditor, CIR conflict log, Intake. Timestamps in `America/New_York`.
4. **Gates** — A eligibility, B PASS/WARN/FAIL checklist, C breakdown 20/20/20/15/10/10/10. Submit UI stays locked under 80/100 unless an explicit override flag is set.
5. **Human approval** — approve / hold / customer-pay. Pause before Pulse/OEM. The “ready for OEM desk” control does **not** file anything (`POST /api/oem/submit` is 403).

Locations: TURNER, ORONO, CARIBOU, HOULTON.

TYM CCC caps: Complaint 255 / Cause 2000 / Correction 255. Flags never go inside those three fields.

## Run locally (one command)

Needs Node 20+.

```bash
npm install && npm start
```

Open [http://127.0.0.1:3847](http://127.0.0.1:3847).

With no `HUB_API_KEY` the five screens load **EXAMPLE fixtures** (fake ROs, fake unit IDs, labeled EXAMPLE photos). Nothing in `server/fixtures.js` is a real customer.

```bash
npm test
```

## Point at the live hub

Copy env, then put the key on the shop PC only — never in git.

```bash
cp .env.example .env
```

```
HUB_URL=https://ericsbrain.com
HUB_API_KEY=...
```

Restart `npm start`. The header pill reads `LIVE HUB` when `GET /api/v1/claims` succeeds. If the key is missing or the hub call fails, the UI stays up on fixtures (`HUB_FALLBACK_TO_MOCK=1`).

Known hub routes (only these are called): `GET /api/v1/claims`, `GET /api/v1/claims/{id}`, `POST /api/v1/claims/{id}/ccc`, `POST /api/v1/claims/{id}/status`, `POST /api/v1/packets`. Probe notes: [docs/HUB_API.md](docs/HUB_API.md). `npm run probe` prints live HTTP codes when a key is present.

Photos on a live claim have no `url`. Hub GET `/api/v1/documents/{id}` is 404. Drop files at `LOCAL_DOCS_DIR/RO_{roNumber}/{filename}` (default `/workspace/lizzy-scraper/downloads`) so the workstation can render them.

Photo Assignment Map roles come from `PHOTO_SORT_DIR/{ro}.json` (`assignments[].file` / `assignment` / `auditor[]`). Hub `doc_type: photo` is not a role and is never treated as close-up.

## Deploy (Node)

This is a single Node process: Express API + static `public/`.

1. Node 20+ on the shop box or a small VPS.
2. `npm ci --omit=dev`
3. Set `PORT`, `HOST=0.0.0.0`, `HUB_URL`, `HUB_API_KEY` in the process environment (systemd, Docker, or a host panel). Do not bake the key into the image.
4. `node server/index.js` (or `npm start`).
5. Reverse-proxy to `127.0.0.1:$PORT` if you want TLS.

Example systemd unit:

```
[Service]
WorkingDirectory=/opt/warranty-director-console
EnvironmentFile=/opt/warranty-director-console/.env
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
```

There is no separate frontend build. Do not deploy `public/` as a static-only site unless you also keep this Node process for `/api/*`.

## How you know it is done

- `npm install && npm start` shows all five nav screens with fixture claims (or live claims if the key works).
- README + `.env.example` explain `HUB_URL` / `HUB_API_KEY`.
- No control in this app files an OEM claim. Customer-pay stays visible. Gate C under 80/100 blocks the OEM-desk control unless override is on.

## Stack

Node 20, Express 5, vanilla JS. No scraper, no Pulse client, no XCMG client.
