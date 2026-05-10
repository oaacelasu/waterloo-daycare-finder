# Claude Code Guide — Waterloo Daycare Finder

## Project Purpose

This project automates the search, tracking, and application process for daycare and homecare providers in the Waterloo Region, Ontario. A baby born October 1, 2025 needs care by March 2027. Waitlists are long — breadth and speed of applications matter.

## Key Context

- **Target region:** Regional Municipality of Waterloo (Waterloo, Kitchener, Cambridge)
- **Care start:** March 2027
- **Baby age at care start:** ~17 months
- **Priority:** Licensed infant care (0–18 months); also track toddler rooms as backup

## Architecture Decisions

- Provider data stored as individual JSON files in `data/providers/` (one file per provider)
- Raw scraped data goes in `data/raw/` (gitignored) — only processed records are committed
- Automation uses Playwright for scraping and form-filling
- Email automation uses Gmail MCP

## Code Conventions

- Language: English only (code, comments, docs)
- No hardcoded personal data in source files — use `.env` for address, credentials, etc.
- Prefer idempotent scripts: running twice should not duplicate providers or send duplicate emails

## Workflow

1. **Discovery** — scrape sources to build the provider list
2. **Enrichment** — add contact info, fees, coordinates, distance
3. **Application** — fill forms or send emails per provider
4. **Tracking** — update `application_status` as responses come in

## Key Files

- `data/providers/` — source of truth for all provider records
- `src/scraper/` — discovery and scraping scripts
- `src/tracker/` — status management
- `src/mailer/` — Gmail integration
- `src/forms/` — Playwright form automation
