# Waterloo Daycare Finder

Automated tool to discover, track, and apply to daycare and homecare providers in the **Waterloo Region, Ontario**.

## Background

Waitlists for licensed daycares in Waterloo can be 1–2+ years long. This tool maximizes the number of applications submitted early, tracks responses, and automates follow-ups — to secure childcare before March 2027.

| | |
|---|---|
| **Baby** | Martin Acelas Sabogal — born October 1, 2025 |
| **Care needed by** | March 1, 2027 (maternity leave ends) |
| **Home** | Strasburg Road, Kitchener, ON |
| **Region** | Regional Municipality of Waterloo |

---

## Current Status

| Metric | Count |
|---|---|
| Total providers discovered | 252 |
| Providers with email address | 138 |
| Emails sent | 0 |
| Waitlisted | 0 |
| Accepted | 0 |

---

## Quick Start

```bash
# 1. Install dependencies
npm install
npx playwright install chromium

# 2. Configure environment
cp .env.example .env
# Edit .env with your real coordinates and Gmail App Password

# 3. Run the full pipeline
npm run discover        # scrape all 252 providers from ontario.ca + One List
npm run enrich          # find emails via One List API name search
npm run report          # generate dashboard → open report.html
npm run apply -- --dry-run --max-km 5   # preview emails for providers within 5km
npm run apply -- --max-km 5             # send inquiry emails (closest first)
```

---

## Workflow

```
discover → enrich → report → apply → monitor (daily) → report
```

### 1. Discover
```bash
npm run discover
```
Scrapes three sources in parallel:
- **ontario.ca** — official Excel dataset (247 active providers in Waterloo Region)
- **One List** — `regionofwaterloo.onehsn.com` JSON API (contact info enrichment)
- **YellowPages.ca** — supplementary fallback

Merges, deduplicates, geocodes, and writes one JSON file per provider to `data/providers/`.

### 2. Enrich
```bash
npm run enrich
# Options:
npm run enrich -- --limit 50      # process only 50 providers
npm run enrich -- --dry-run       # show what would be found, don't write files
```
Searches the One List API by provider name to find email addresses and websites not available in the base dataset. Processes providers in order of distance from home.

### 3. Report
```bash
npm run report
open report.html
```
Generates an interactive HTML dashboard with:
- Stats cards (total, with email, applied, waitlisted, accepted)
- Filterable/sortable table of all providers
- Color-coded application status badges
- Click-through links to websites and One List profiles

### 4. Apply
```bash
# Preview first (always)
npm run apply -- --dry-run --max-km 5

# Send to providers within 5km
npm run apply -- --max-km 5

# Send to all providers with email
npm run apply

# Options
--dry-run          # preview without sending
--max-km N         # only send to providers within N km (recommended: start with 5)
--limit N          # send at most N emails this run
```
Sends the bilingual (English + French) inquiry email from `daycare.acelas.sabogal@gmail.com`, CC'ing both parents. Updates `application_status` to `applied` after each send. Respects Gmail rate limits (1 email/sec).

### 5. Monitor (daily)
```bash
# Via Claude Code skill (recommended):
/daycare-monitor

# Or manually:
npm run monitor
```
The `/daycare-monitor` skill reads unread emails from the daycare inbox, classifies each reply (waitlisted / accepted / rejected / needs more info), updates the provider JSON files, and drafts any required follow-up emails for approval.

---

## Project Structure

```
daycare/
├── data/
│   ├── raw/                    # scraped source files (gitignored)
│   └── providers/              # one JSON file per provider (source of truth)
├── src/
│   ├── scraper/
│   │   ├── discover.ts         # main discovery pipeline
│   │   ├── enrich-emails.ts    # One List email enrichment
│   │   └── sources/
│   │       ├── ontario.ts      # ontario.ca Excel dataset scraper
│   │       ├── onelist.ts      # One List JSON API scraper
│   │       └── google.ts       # YellowPages fallback scraper
│   ├── mailer/
│   │   ├── mailer.ts           # nodemailer/Gmail SMTP transport
│   │   ├── apply.ts            # send inquiry emails
│   │   ├── monitor.ts          # IMAP inbox reader
│   │   └── templates/
│   │       └── inquiry.txt     # bilingual email template
│   ├── tracker/
│   │   └── report.ts           # HTML dashboard generator
│   └── lib/
│       ├── schema.ts           # Provider type + ApplicationStatus
│       ├── providers.ts        # read/write/upsert provider files
│       ├── geocode.ts          # Nominatim geocoding
│       └── distance.ts         # Haversine distance calculation
├── report.html                 # generated dashboard (gitignored)
├── CLAUDE.md                   # guidance for Claude Code
├── .env                        # real credentials (gitignored)
└── .env.example                # template with all required variables
```

---

## Data Model

```json
{
  "id": "risingoaks-early-learning-john-sweeney-185-activa-avenue",
  "name": "Risingoaks Early Learning | John Sweeney",
  "type": "licensed-daycare",
  "address": "185 Activa Avenue, Kitchener, ON N2E 4A1",
  "coordinates": { "lat": 43.407354, "lng": -80.511797 },
  "distance_km": 2.6,
  "phone": "(519) 742-6291",
  "email": "johnsweeney@RisingOaks.ca",
  "website": "https://www.risingoaks.ca",
  "one_list_url": "https://regionofwaterloo.onehsn.com/...",
  "accepts_infant": true,
  "min_age_months": null,
  "max_age_months": null,
  "monthly_fee_estimate": null,
  "subsidy_available": null,
  "sources": ["ontario.ca", "one-list"],
  "application_status": "not_started",
  "applied_at": null,
  "notes": "Program: Full Day. Language: English",
  "last_updated": "2026-05-10"
}
```

**Application status values:** `not_started` → `applied` → `waitlisted` / `rejected` / `accepted` / `needs_more_info`

---

## Environment Variables

See `.env.example` for all required variables:

| Variable | Description |
|---|---|
| `HOME_ADDRESS` | Your home address (used for geocoding reference) |
| `HOME_LAT` / `HOME_LNG` | Home coordinates for distance calculation |
| `BABY_NAME` / `BABY_DOB` / `BABY_CARE_START` | Baby profile |
| `FATHER_NAME` / `FATHER_EMAIL` | Father contact info |
| `MOTHER_NAME` / `MOTHER_EMAIL` | Mother contact info |
| `CONTACT_PHONE` | Phone shown in application emails |
| `DAYCARE_EMAIL` | Dedicated Gmail for sending applications |
| `GMAIL_USER` | Same as DAYCARE_EMAIL |
| `GMAIL_APP_PASSWORD` | Gmail App Password (not your account password) |
| `GMAIL_CC_FATHER` / `GMAIL_CC_MOTHER` | CC recipients on every sent email |

---

## Key Sources

- [Ontario Licensed Child Care Search](https://www.ontario.ca/page/find-licensed-child-care)
- [One List Waterloo Region](https://regionofwaterloo.onehsn.com/ux_2_0/Landing/FindChildCare)
- [Region of Waterloo Child Care](https://www.regionofwaterloo.ca/en/living-here/child-care.aspx)
