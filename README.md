# Waterloo Daycare Finder

Automated tool to discover, track, and apply to daycare and homecare providers in the **Waterloo Region, Ontario**.

## Background

Waitlists for licensed daycares in Waterloo can be 1–2+ years long. This tool helps maximize the number of applications submitted early, track responses, and automate follow-ups — so that childcare is secured before March 2027.

**Baby born:** October 1, 2025  
**Care needed by:** March 2027  
**Region:** City of Waterloo, Kitchener, Cambridge (Regional Municipality of Waterloo)

---

## Features (planned)

| Feature | Status |
|---|---|
| Discover all licensed daycares in Waterloo region | planned |
| Discover all licensed homecares in Waterloo region | planned |
| Categorize by type, distance, price, age range | planned |
| Track application status per provider | planned |
| Auto-fill online application forms (Playwright) | planned |
| Send inquiry emails via Gmail | planned |
| Read and parse email replies | planned |
| Dashboard / report of coverage | planned |

---

## Project Structure

```
daycare/
├── data/
│   ├── raw/            # scraped data (gitignored)
│   └── providers/      # curated provider records (JSON)
├── src/
│   ├── scraper/        # discovery scripts (Playwright)
│   ├── tracker/        # application status management
│   ├── mailer/         # Gmail MCP integration
│   └── forms/          # form-filling automation
├── scripts/            # one-off utility scripts
├── CLAUDE.md           # guidance for Claude Code
└── README.md
```

---

## Data Model

Each provider record lives in `data/providers/` as a JSON file:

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
  "accepts_infant": true,
  "min_age_months": 0,
  "monthly_fee_estimate": null,
  "subsidy_available": null,
  "application_status": "not_started | applied | waitlisted | rejected | accepted",
  "applied_at": null,
  "notes": "",
  "last_updated": "2026-05-09"
}
```

---

## Automation Stack

- **Playwright** — web scraping + form automation
- **Gmail MCP** — send/read emails through Claude
- **Claude Code** — orchestrates agents for discovery and application

---

## Getting Started

```bash
# Install dependencies (once stack is chosen)
npm install   # or pip install -r requirements.txt

# Copy environment template
cp .env.example .env
# Fill in your home address coordinates and Gmail credentials
```

---

## Key Sources

- [Region of Waterloo Child Care Registry](https://www.regionofwaterloo.ca/en/living-here/child-care.aspx)
- Ontario licensed child care search: https://www.ontario.ca/page/find-licensed-child-care
- One List Waterloo Region (centralized waitlist system)
