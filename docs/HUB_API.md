# Hub API — what this console actually calls

Live hub: `https://ericsbrain.com`

Auth: header `X-Api-Key`. Without it the PHP front door returns:

```json
{ "ok": false, "error": "unauthorized", "message": "Missing X-Api-Key header." }
```

A dummy key returns `Invalid API key.` (still HTTP 401).

The hub is PHP 8.3 on LiteSpeed. `/` redirects to `/login.php` (session cookie `sr1w`). That browser console is a different app (`action.php`). This Director talks only to `/api/v1/*`.

## Known working routes (from the product brief)

These are the only hub paths the adapter will call:

| Method | Path | Used for |
| --- | --- | --- |
| GET | `/api/v1/claims` | Morning queue |
| GET | `/api/v1/claims/{id}` | Workstation / gates / approval |
| POST | `/api/v1/claims/{id}/ccc` | Save Complaint / Cause / Correction |
| POST | `/api/v1/claims/{id}/status` | Hub status `needs_info` or `submitted` |
| POST | `/api/v1/packets` | Packet ingest |

Probed from this VM (no key in the environment):

- Each of the five routes above answers **401 Missing X-Api-Key** — the path is on the API front door.
- `GET /api/v1/nope` also answers 401 with the same body. The front door authenticates **before** it is possible to tell a missing route from a real one. That is why this console does **not** invent extra hub endpoints (`/activity`, `/gates`, `/agents`, …).
- `GET /` → 302 `/login.php`
- OpenAPI / swagger / `/docs` are not public (404 HTML).

Run `npm run probe` on a machine that has `HUB_API_KEY` to record HTTP codes with a real key. Results are not committed.

## Request bodies this adapter sends

`POST /api/v1/claims/{id}/ccc`

```json
{ "complaint": "...", "cause": "...", "correction": "..." }
```

`POST /api/v1/claims/{id}/status`

```json
{ "status": "needs_info" }
```

`POST /api/v1/packets`

```json
{ "packet": "<string or object>" }
```

## Response shapes we accept

The hub payload is not published. `server/normalize.js` accepts common wrappers and field names:

- List: `[...]` or `{ claims: [...] }` or `{ data: [...] }`
- One: `{ claim: {...} }` or `{ data: {...} }` or a bare object with `id` / `claim_key`
- Snake or camel: `ro_number`, `job_title`, `meter_hours`, `eligibility`, `ccc.complaint`, etc.

Missing Director-only fields (Gate B/C, evidence split, photo roles) are computed locally so the five screens stay real.

Gate C buckets are 20 / 20 / 20 / 15 / 10 / 10 / 10 (105 raw). The board shows a /100 total (`round(raw / 105 * 100)`). The submit UI locks under 80 on that /100 number unless an override flag is set.

## What this console will never call

- TYM Pulse file / auto-submit
- XCMG OEM file / auto-submit
- Any scraper
- Mass-submit
- Local `/api/oem/submit` is implemented only to return **403**

Human approve / hold / customer-pay is a Director overlay. It does not file an OEM claim. Setting hub status to `submitted` means the **hub record** is marked submitted — the OEM desk still files Pulse/XCMG by hand.
