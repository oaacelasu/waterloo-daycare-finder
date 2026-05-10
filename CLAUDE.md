# Claude Code Guide — Waterloo Daycare Finder

## Project Purpose

Automates the search, tracking, and application process for daycare and homecare providers in the Waterloo Region, Ontario. Baby Martin Acelas Sabogal (born Oct 1, 2025) needs care by March 2027. Waitlists are long — breadth and speed of applications matter.

## Key Context

- **Target region:** Regional Municipality of Waterloo (Waterloo, Kitchener, Cambridge)
- **Care start:** March 1, 2027 (maternity leave ends)
- **Baby age at care start:** ~17 months
- **Home:** Strasburg Road, Kitchener, ON N2E 0H7
- **Priority order:** closest first — default radius 5km, expand manually if needed
- **Primary inbox:** daycare.acelas.sabogal@gmail.com

## Architecture

- Provider data: individual JSON files in `data/providers/` (one per provider, ~252 total)
- Raw scraped data: `data/raw/` (gitignored)
- Email sending: nodemailer + Gmail App Password (SMTP) — NOT Gmail MCP
- Email reading: imap-simple (IMAP) for inbox monitoring
- Geocoding: Nominatim/OpenStreetMap (free, no API key needed)
- Scraping: Playwright for JS-heavy pages, node-fetch + cheerio for static HTML

## Code Conventions

- Language: English only (code, comments, docs)
- No hardcoded personal data — all in `.env`
- Scripts are idempotent: running twice must not duplicate providers or send duplicate emails
- Never send real emails without running `--dry-run` first
- Default apply radius: `--max-km 5` (expand manually if that range yields nothing)

## npm Scripts

| Command | What it does |
|---|---|
| `npm run discover` | Scrape ontario.ca + One List + YellowPages, merge, geocode, write providers |
| `npm run enrich` | Search One List API by name to find missing emails |
| `npm run apply -- --dry-run --max-km 5` | Preview emails to send within 5km |
| `npm run apply -- --max-km 5` | Send inquiry emails (closest first) |
| `npm run monitor` | Read unread emails from inbox, output JSON |
| `npm run report` | Generate `report.html` interactive dashboard |

## Claude Code Skills

- `/daycare-monitor` — reads inbox replies, classifies responses (waitlisted / accepted / rejected / needs_more_info), updates provider JSON files, drafts follow-up emails for approval

## Workflow

```
discover → enrich → report (review dashboard) → apply (--dry-run first) → /daycare-monitor daily → report
```

## Key Files

| Path | Purpose |
|---|---|
| `data/providers/` | Source of truth — all provider records |
| `src/scraper/discover.ts` | Main discovery pipeline |
| `src/scraper/enrich-emails.ts` | One List name-search email enrichment |
| `src/scraper/sources/ontario.ts` | ontario.ca Excel scraper |
| `src/scraper/sources/onelist.ts` | One List JSON API scraper |
| `src/mailer/apply.ts` | Email sending pipeline |
| `src/mailer/monitor.ts` | IMAP inbox reader (outputs JSON) |
| `src/mailer/templates/inquiry.txt` | Bilingual EN/FR email template |
| `src/tracker/report.ts` | HTML dashboard generator |
| `src/lib/schema.ts` | Provider type definitions |
| `src/lib/providers.ts` | Read/write/upsert provider files |

## Provider Status Values

`not_started` → `applied` → `waitlisted` / `rejected` / `accepted` / `needs_more_info`

Never downgrade a status (e.g., don't change `waitlisted` back to `applied`).

## Data Sources

1. **ontario.ca Excel dataset** — 247 active licensed providers in Waterloo Region
2. **One List API** (`regionofwaterloo.onehsn.com`) — enriches with email/website via name search; covers ~138 providers
3. **YellowPages.ca** — supplementary fallback (low yield)
