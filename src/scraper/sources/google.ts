import { chromium } from 'playwright';
import { Provider, ProviderType } from '../../lib/schema.js';
import { slugify } from '../../lib/providers.js';

// Searches YellowPages.ca for additional providers not in ontario.ca or One List.
// Note: ontario.ca covers all licensed providers. This source adds unlisted homecares
// and newly opened centres that may not appear in official datasets yet.

const SEARCHES = [
  { term: 'child+care', location: 'Waterloo%2C+ON' },
  { term: 'daycare', location: 'Kitchener%2C+ON' },
  { term: 'home+child+care', location: 'Cambridge%2C+ON' },
];

const WATERLOO_CITIES = ['waterloo', 'kitchener', 'cambridge', 'elmira', 'breslau', 'new hamburg'];

interface YPResult {
  name: string;
  address: string;
  phone: string;
  website: string;
  type: ProviderType;
}

async function scrapeYellowPages(
  page: import('playwright').Page,
  term: string,
  location: string
): Promise<YPResult[]> {
  const url = `https://www.yellowpages.ca/search/si/1/${term}/${location}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForTimeout(1500);

  return page.$$eval('[class*="listing"]', els =>
    els.slice(0, 20).map(el => ({
      name: el.querySelector('[class*="business-name"], h3, h2')?.textContent?.trim() ?? '',
      address: el.querySelector('[class*="address"], address, [itemprop="address"]')?.textContent?.trim() ?? '',
      phone: el.querySelector('[class*="phone"], [itemprop="telephone"]')?.textContent?.trim() ?? '',
      website: (el.querySelector('a[href*="http"]') as HTMLAnchorElement)?.href ?? '',
      type: 'licensed-daycare' as const,
    }))
  );
}

function isWaterlooRegion(address: string): boolean {
  const lower = address.toLowerCase();
  return WATERLOO_CITIES.some(city => lower.includes(city));
}

export async function scrapeGoogle(): Promise<Partial<Provider>[]> {
  console.log('[google] Searching YellowPages.ca for additional Waterloo Region providers...');

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const seen = new Set<string>();
  const results: Partial<Provider>[] = [];

  for (const { term, location } of SEARCHES) {
    process.stdout.write(`\r[google] Searching: ${term} in ${location}...`);
    try {
      const raw = await scrapeYellowPages(page, term, location);
      for (const r of raw) {
        if (!r.name || !isWaterlooRegion(r.address)) continue;
        const id = slugify(r.name, r.address);
        if (seen.has(id)) continue;
        seen.add(id);
        results.push({
          id,
          name: r.name,
          type: r.type,
          address: r.address,
          phone: r.phone,
          email: '',
          website: r.website,
          one_list_url: '',
          accepts_infant: true,
          sources: ['google'],
          notes: 'Found via YellowPages.ca search.',
        });
      }
      await new Promise(res => setTimeout(res, 1500));
    } catch (err) {
      console.warn(`\n[google] Search failed for ${term}/${location}:`, err);
    }
  }

  console.log(`\n[google] Found ${results.length} additional candidate providers.`);
  await browser.close();
  return results;
}
