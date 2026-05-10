# Waterloo Daycare Finder — Implementation Plan

**Date:** 2026-05-09  
**Spec:** `docs/superpowers/specs/2026-05-09-daycare-finder-design.md`  
**Status:** Ready to implement

---

## Milestones

| # | Milestone | Output |
|---|---|---|
| 1 | Project bootstrap | `package.json`, `tsconfig.json`, deps installed |
| 2 | Shared library | `src/lib/schema.ts`, `providers.ts`, `distance.ts` |
| 3 | Discovery — Source 1 | ontario.ca scraper |
| 4 | Discovery — Source 2 | One List Waterloo scraper |
| 5 | Discovery — Source 3 | Google search sweep |
| 6 | Discovery — Merge & geocode | Dedup + distance enrichment + `npm run discover` |
| 7 | Email template | `src/mailer/templates/inquiry.txt` |
| 8 | Apply script | `npm run apply` — queue + Gmail MCP integration |
| 9 | Monitor script | `npm run monitor` — inbox read + status update |
| 10 | Report script | `npm run report` — coverage summary |
| 11 | End-to-end test run | Dry-run discover → apply (limit 1) → report |

---

## Step-by-step tasks

### Milestone 1 — Project bootstrap

**1.1 — Initialize npm project**
```bash
cd /Users/danielasabogalnieto/daycare
npm init -y
```
Set `"type": "module"` and `"name": "waterloo-daycare-finder"` in `package.json`.

**1.2 — Install dependencies**
```bash
npm install --save-dev typescript tsx @types/node
npm install playwright cheerio node-fetch dotenv
npm install --save-dev @playwright/test
npx playwright install chromium
```

**1.3 — Create `tsconfig.json`**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true
  },
  "include": ["src/**/*", "scripts/**/*"]
}
```

**1.4 — Add npm scripts to `package.json`**
```json
"scripts": {
  "discover": "tsx src/scraper/discover.ts",
  "apply":    "tsx src/mailer/apply.ts",
  "monitor":  "tsx src/mailer/monitor.ts",
  "report":   "tsx src/tracker/report.ts"
}
```

---

### Milestone 2 — Shared library (`src/lib/`)

**2.1 — `src/lib/schema.ts`**
Export the `Provider` TypeScript interface matching the data model in the spec. All fields typed, `application_status` as a union type.

**2.2 — `src/lib/providers.ts`**
- `readAllProviders(): Provider[]` — reads all JSON files from `data/providers/`
- `upsertProvider(p: Provider): void` — write/merge by slug; never overwrites `application_status` if already set beyond `not_started`
- `slugify(name: string, address: string): string` — deduplication key generator
- `updateStatus(id: string, status: Provider['application_status'], notes?: string): void`

**2.3 — `src/lib/distance.ts`**
- `haversine(lat1, lng1, lat2, lng2): number` — returns km
- `distanceFromHome(coords: {lat: number, lng: number}): number` — reads `HOME_LAT`/`HOME_LNG` from env

---

### Milestone 3 — Discovery: ontario.ca scraper

**File:** `src/scraper/sources/ontario.ts`  
**Export:** `scrapeOntario(): Promise<Partial<Provider>[]>`

- Fetch the Ontario licensed child care search page filtered to Waterloo Region
- Parse HTML with Cheerio
- Extract: name, address, phone, type (centre vs home child care)
- Return array of partial Provider records (no coordinates yet)
- Log count of records found

---

### Milestone 4 — Discovery: One List Waterloo scraper

**File:** `src/scraper/sources/onelist.ts`  
**Export:** `scrapeOneList(): Promise<Partial<Provider>[]>`

- Launch Playwright (headless Chromium)
- Navigate to One List Waterloo Region search page
- Paginate through all results
- For each provider: visit detail page, extract fee range, min/max age, One List URL
- Return partial Provider records enriched with One List fields
- Close browser when done

---

### Milestone 5 — Discovery: Google search sweep

**File:** `src/scraper/sources/google.ts`  
**Export:** `scrapeGoogle(): Promise<Partial<Provider>[]>`

- Playwright navigates Google with targeted queries:
  - `"licensed daycare" "waterloo" OR "kitchener" OR "cambridge" ontario`
  - `"home child care" "N2" OR "N3" ontario`
- Parse organic results: title → name, URL → website, snippet → address hint
- Filter: keep only results with Waterloo Region postal codes (N2*, N3*)
- Return partial Provider records
- Respect rate: add random 2–4s delay between queries

---

### Milestone 6 — Merge, deduplicate, geocode

**File:** `src/scraper/discover.ts` (entry point for `npm run discover`)

**Steps:**
1. Run all three source scrapers in sequence
2. Merge: ontario.ca records are the base; One List and Google records upserted by `slugify()` key
3. For each record missing `coordinates`: call Google Maps Geocoding API
4. Compute `distance_km` via `distanceFromHome()`
5. Write/upsert each record to `data/providers/<slug>.json`
6. Print summary: total discovered, new, updated, geocoding failures

**Geocoding helper:** `src/lib/geocode.ts`
- `geocodeAddress(address: string): Promise<{lat: number, lng: number} | null>`
- Uses `GOOGLE_MAPS_API_KEY` from env
- Returns `null` on failure (provider saved with `coordinates: null`, `distance_km: null`)

---

### Milestone 7 — Email template

**File:** `src/mailer/templates/inquiry.txt`

Plain-text email template with placeholders:
- `{{provider_name}}` — daycare name
- `{{baby_name}}` — Martin Acelas Sabogal
- `{{baby_dob}}` — October 1, 2025
- `{{care_start}}` — March 2027
- `{{baby_age_at_start}}` — ~17 months
- `{{father_name}}` — Oscar Antonio Acelas Upegui
- `{{mother_name}}` — Laura Daniela Sabogal Nieto
- `{{contact_phone}}` — from env (`FATHER_PHONE` if added)
- `{{reply_email}}` — daycare.acelas.sabogal@gmail.com

Tone: warm, brief, bilingual-aware (English body, mention available in French on request).

**Template renderer:** `src/lib/template.ts`
- `renderTemplate(templatePath: string, vars: Record<string, string>): string`

---

### Milestone 8 — Apply script

**File:** `src/mailer/apply.ts` (entry point for `npm run apply`)

**Steps:**
1. Read all providers via `readAllProviders()`
2. Filter: `application_status === 'not_started'` AND (`accepts_infant === true` OR `min_age_months <= 17`)
3. Sort ascending by `distance_km` (nulls last)
4. Apply batch limit: `--limit` CLI arg, default 20
5. For each provider in batch:
   a. Skip if `applied_at` already set (idempotency guard)
   b. Print provider name, distance, email to console
   c. Render inquiry email from template
   d. **Pause and instruct Claude** to send via Gmail MCP:
      - From: `daycare.acelas.sabogal@gmail.com`
      - To: provider email
      - CC: `oaacelasu@gmail.com`, `daniela.sabogal.nieto@gmail.com`
      - Subject: `Childcare inquiry — [Provider Name] — Starting March 2027`
   e. After send confirmed: `updateStatus(id, 'applied')`, set `applied_at`
6. Print final count: N applied, M skipped (already applied), K skipped (no email)

---

### Milestone 9 — Monitor script

**File:** `src/mailer/monitor.ts` (entry point for `npm run monitor`)

**Steps:**
1. Read all providers with `application_status === 'applied'`
2. Build lookup map: provider email domain → provider ID
3. **Instruct Claude** to use Gmail MCP to:
   - Read threads in `daycare.acelas.sabogal@gmail.com` inbox from the past 7 days
   - For each thread: check if sender matches a known provider domain or subject contains a provider name
   - Classify: `waitlisted` | `rejected` | `accepted` | `needs_more_info`
   - Return structured list: `[{ providerId, status, excerpt }]`
4. Script receives classifications, calls `updateStatus()` for each match
5. Unmatched threads appended to `data/unmatched.json`
6. Print summary of all changes

---

### Milestone 10 — Report script

**File:** `src/tracker/report.ts` (entry point for `npm run report`)

**Steps:**
1. Read all providers
2. Group by `application_status`
3. Print console summary table (see spec for format)
4. Print "Closest unapplied" top 5
5. Optionally write `data/report.md` if `--save` flag passed

---

### Milestone 11 — End-to-end dry run

1. Copy `.env.example` to `.env`, fill in real coordinates for 599 Strasburg Rd (`43.4063, -80.4800`) and Google Maps API key
2. Run `npm run discover` — verify at least one provider JSON written to `data/providers/`
3. Run `npm run apply --limit=1` — verify email drafted and sent via Gmail MCP
4. Run `npm run report` — verify summary prints correctly
5. Check `data/providers/` for status update on applied provider

---

## File tree after full implementation

```
src/
├── lib/
│   ├── schema.ts
│   ├── providers.ts
│   ├── distance.ts
│   ├── geocode.ts
│   └── template.ts
├── scraper/
│   ├── discover.ts          ← npm run discover
│   └── sources/
│       ├── ontario.ts
│       ├── onelist.ts
│       └── google.ts
├── mailer/
│   ├── apply.ts             ← npm run apply
│   ├── monitor.ts           ← npm run monitor
│   └── templates/
│       └── inquiry.txt
├── tracker/
│   └── report.ts            ← npm run report
└── forms/                   ← Phase 2 (Playwright form-filling, out of scope)
```

---

## Out of scope (Phase 2)

- Playwright form-filling automation
- Auto-responding to `needs_more_info` replies
- Web dashboard / UI
- Scheduled cron automation (run manually for now)
