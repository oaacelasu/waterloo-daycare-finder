# Waterloo Daycare Finder — Design Spec

**Date:** 2026-05-09  
**Status:** Approved  
**Goal:** Automate discovery, application, and monitoring for daycare and homecare providers in the Waterloo Region for a baby born October 1, 2025, with care needed by March 2027.

---

## Context

Waitlists for licensed daycares in Waterloo Region can be 1–2+ years long. The strategy is breadth-first: apply to every eligible provider as quickly as possible, sorted by distance from home, then monitor daily for responses.

### Baby
- **Name:** Martin Acelas Sabogal
- **DOB:** October 1, 2025
- **Age at care start:** ~17 months
- **Care type needed:** Licensed infant care (0–18 months); toddler rooms as backup

### Family
- **Father:** Oscar Antonio Acelas Upegui (b. March 21, 1993) — oaacelasu@gmail.com
- **Mother:** Laura Daniela Sabogal Nieto (b. May 22, 1995) — daniela.sabogal.nieto@gmail.com
- **Home:** Unit 502 – 599 Strasburg Road, Kitchener, ON N2E 0H7
- **Region:** City of Waterloo, Kitchener, Cambridge (Regional Municipality of Waterloo)
- **Care start:** March 2027

### Application email
All daycare applications are sent **from** Martin's dedicated Gmail account (`daycare.acelas.sabogal@gmail.com`). Both parents are **CC'd** on every outgoing email, so all replies land in three inboxes. The monitor phase reads replies from Martin's inbox via Gmail MCP.

---

## Stack

| Concern | Tool |
|---|---|
| Language | TypeScript (Node.js) |
| Scraping (JS-heavy pages) | Playwright |
| Scraping (static HTML) | node-fetch + Cheerio |
| Email send/read | Gmail MCP (authorized on daycare.acelas.sabogal@gmail.com) |
| Geocoding | Google Maps Geocoding API |
| Distance calc | Haversine formula (no API needed) |
| Provider storage | Individual JSON files in `data/providers/` |
| Orchestration | Claude Code + npm scripts |

---

## Architecture

Four independent phases, each a standalone `npm run <phase>` command. They share a common data layer (JSON files). Claude Code orchestrates Gmail MCP at apply and monitor time.

```
npm run discover   →   npm run apply   →   npm run monitor   →   npm run report
     (once)              (batched)           (daily)               (anytime)
```

### Shared modules (`src/lib/`)

- **`schema.ts`** — TypeScript type for the Provider record
- **`providers.ts`** — read/write/upsert provider JSON files; deduplication logic
- **`distance.ts`** — Haversine formula; reads `HOME_LAT` / `HOME_LNG` from `.env`

---

## Data Model

Each provider is stored as `data/providers/<slug>.json`:

```json
{
  "id": "unique-slug",
  "name": "Provider Name",
  "type": "licensed-daycare | homecare | nursery-school | other",
  "address": "123 Main St, Waterloo, ON",
  "coordinates": { "lat": 43.46, "lng": -80.52 },
  "distance_km": 2.3,
  "phone": "",
  "email": "",
  "website": "",
  "one_list_url": "",
  "accepts_infant": true,
  "min_age_months": 0,
  "max_age_months": 18,
  "monthly_fee_estimate": null,
  "subsidy_available": null,
  "sources": ["ontario.ca", "one-list", "google"],
  "application_status": "not_started | applied | waitlisted | rejected | accepted | needs_more_info",
  "applied_at": null,
  "notes": "",
  "last_updated": "2026-05-09"
}
```

**Deduplication key:** normalized `name` + first line of `address` (lowercase, punctuation stripped). Matching records across sources are merged — data from One List enriches the ontario.ca base record.

---

## Phase 1 — Discovery (`npm run discover`)

### Sources (run in sequence, then merged)

**Source 1: Ontario Child Care Search (`ontario.ca`)**
- Fetch + Cheerio (static HTML)
- Filter by Region = Waterloo
- Extracts: name, address, phone, type
- ~150–200 records expected; authoritative for licensed centres

**Source 2: One List Waterloo Region**
- Playwright (JavaScript-rendered portal)
- Navigates provider list, visits each detail page
- Extracts: fee info, age ranges, direct application/One List URL, waitlist status
- Enriches ontario.ca records where names match

**Source 3: Google search sweep**
- Playwright
- Queries for `"licensed daycare" OR "home child care"` in Waterloo/Kitchener/Cambridge
- Filters results by Waterloo Region postal codes (N2, N3 prefix)
- Captures providers not on official lists (private homecares, newer centres)

### Merge + Deduplicate

1. ontario.ca records form the base
2. One List records merged in by deduplication key
3. Google results added only if no match found (new providers)
4. `sources[]` field tracks which sources confirmed each record

### Geocoding + Distance

- Providers missing `coordinates` are geocoded via Google Maps Geocoding API (`GOOGLE_MAPS_API_KEY` in `.env`)
- `distance_km` computed via Haversine from `HOME_LAT` / `HOME_LNG`
- Providers with geocoding failures get `distance_km: null` and sort to end of apply queue

### Idempotency

Running `discover` twice is safe. Existing records are updated in place via upsert — no duplicates created, no existing `application_status` overwritten.

---

## Phase 2 — Application (`npm run apply`)

### Queue preparation (script)

Reads all provider JSON files. Filters to:
- `application_status === "not_started"`
- `accepts_infant === true` OR `min_age_months <= 17`

Sorted ascending by `distance_km` (nulls last). Prints ranked queue.

### Batch size

`npm run apply --limit=20` (default). Adjust to pace sends and avoid Gmail spam filters.

### Sending (Claude + Gmail MCP)

For each provider in the queue, Claude:
1. Composes a personalized inquiry email from the template at `src/mailer/templates/inquiry.txt`
2. Substitutes: `{{provider_name}}`, `{{care_start}}`, `{{baby_name}}`, `{{baby_dob}}`, `{{father_name}}`, `{{mother_name}}`
3. Sends via Gmail MCP **from** `daycare.acelas.sabogal@gmail.com`, **CC** `oaacelasu@gmail.com` and `daniela.sabogal.nieto@gmail.com`
4. Updates provider JSON: `application_status → applied`, `applied_at → today`

### Idempotency guard

Script checks `applied_at` before sending. If already set, provider is skipped. Running `apply` twice never sends duplicate emails.

### Email template

Lives at `src/mailer/templates/inquiry.txt`. Single template with placeholders. Tone: warm, brief, professional. Mentions baby's age at care start to help providers confirm eligibility.

---

## Phase 3 — Monitoring (`npm run monitor`)

Run daily (manually or via cron). Claude uses Gmail MCP to:

1. Read inbox threads where sender domain or subject matches a known provider
2. Classify reply as: `waitlisted` | `rejected` | `accepted` | `needs_more_info`
3. Update provider JSON with new status and a short `notes` excerpt from the email
4. Print a summary of all status changes made

### `needs_more_info` status

Used when a provider replies asking for additional information (a form link, a phone call, more details about the child). These are flagged for parent attention — Claude does not auto-respond.

### Unmatched replies

If a Gmail reply cannot be matched to any known provider, it is appended to `data/unmatched.json` for manual review. Nothing is silently discarded.

---

## Phase 4 — Reporting (`npm run report`)

Reads all provider JSON files and prints:

```
Total providers discovered:     187
  Applied:                       45  (24%)
  Waitlisted:                    12
  Needs more info:                3
  Accepted:                       0
  Rejected:                       8
  Not started:                  119

Closest unapplied (next 5):
  1. ABC Daycare          0.8 km   not_started
  2. Sunshine Home Care   1.2 km   not_started
  ...
```

Optionally writes `data/report.md` for a persistent snapshot.

---

## Error Handling

| Scenario | Behavior |
|---|---|
| Scraping source fails | Log error, continue with remaining sources |
| Geocoding fails | `distance_km: null`, sorts to bottom of queue |
| Email send fails | Status stays `not_started`, picked up next apply run |
| Gmail reply unmatched | Appended to `data/unmatched.json` |

---

## Audit Trail

No external database. All state lives in JSON files. `git commit` after each phase provides a full history of when each application was sent and each status changed.

---

## Out of Scope (Phase 1)

- Playwright form-filling automation (email-only for now)
- Auto-responding to `needs_more_info` replies
- Web dashboard / UI
- French-language email templates
- SMS or phone call automation
