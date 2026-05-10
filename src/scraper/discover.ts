import 'dotenv/config';
import { scrapeOntario } from './sources/ontario.js';
import { scrapeOneList } from './sources/onelist.js';
import { scrapeGoogle } from './sources/google.js';
import { upsertProvider, readAllProviders, slugify } from '../lib/providers.js';
import { geocodeAddress } from '../lib/geocode.js';
import { distanceFromHome } from '../lib/distance.js';
import { Provider } from '../lib/schema.js';

async function geocodeAndEnrich(providers: Provider[]): Promise<void> {
  const missing = providers.filter(p => p.coordinates == null);
  if (!missing.length) return;

  console.log(`\n[discover] Geocoding ${missing.length} providers missing coordinates...`);
  let done = 0;
  let failed = 0;

  for (const p of missing) {
    process.stdout.write(`\r[discover] Geocoding ${done + 1}/${missing.length}...`);
    const coords = await geocodeAddress(p.address);
    if (coords) {
      p.coordinates = coords;
      p.distance_km = distanceFromHome(coords);
    } else {
      failed++;
    }
    done++;
    // Stay well within Google Maps free tier rate limit
    await new Promise(r => setTimeout(r, 200));
  }
  console.log(`\n[discover] Geocoding done. ${done - failed} succeeded, ${failed} failed.`);
}

function computeDistances(providers: Provider[]): void {
  for (const p of providers) {
    if (p.coordinates && p.distance_km == null) {  // covers both null and undefined
      p.distance_km = distanceFromHome(p.coordinates);
    }
  }
}

function mergeInto(
  base: Map<string, Partial<Provider>>,
  incoming: Partial<Provider>[],
  sourceName: string
): { added: number; updated: number } {
  let added = 0;
  let updated = 0;

  for (const p of incoming) {
    if (!p.id || !p.name) continue;

    // Also try matching by normalized name+address in case IDs differ across sources
    const existing = base.get(p.id);
    if (existing) {
      // Merge: prefer richer data — fill in blanks, keep existing status fields
      if (!existing.email && p.email) existing.email = p.email;
      if (!existing.phone && p.phone) existing.phone = p.phone;
      if (!existing.website && p.website) existing.website = p.website;
      if (!existing.one_list_url && p.one_list_url) existing.one_list_url = p.one_list_url;
      if (!existing.coordinates && p.coordinates) existing.coordinates = p.coordinates;
      if (existing.min_age_months === null && p.min_age_months !== null) existing.min_age_months = p.min_age_months;
      if (existing.max_age_months === null && p.max_age_months !== null) existing.max_age_months = p.max_age_months;
      if (existing.monthly_fee_estimate === null && p.monthly_fee_estimate !== null) existing.monthly_fee_estimate = p.monthly_fee_estimate;
      if (existing.subsidy_available === null && p.subsidy_available !== null) existing.subsidy_available = p.subsidy_available;
      existing.sources = Array.from(new Set([...(existing.sources ?? []), ...(p.sources ?? [])]));
      updated++;
    } else {
      base.set(p.id, { ...p });
      added++;
    }
  }

  console.log(`[discover] ${sourceName}: +${added} new, ~${updated} enriched existing.`);
  return { added, updated };
}

async function main() {
  console.log('=== Waterloo Daycare Finder — Discovery ===\n');

  // ── Step 1: Run scrapers ──────────────────────────────────────────────────
  console.log('[discover] Running scrapers...\n');

  const [ontarioResults, oneListResults, googleResults] = await Promise.allSettled([
    scrapeOntario(),
    scrapeOneList(),
    scrapeGoogle(),
  ]);

  const ontario = ontarioResults.status === 'fulfilled' ? ontarioResults.value : [];
  const oneList = oneListResults.status === 'fulfilled' ? oneListResults.value : [];
  const google  = googleResults.status  === 'fulfilled' ? googleResults.value  : [];

  if (ontarioResults.status === 'rejected') console.error('[discover] ontario.ca failed:', ontarioResults.reason);
  if (oneListResults.status === 'rejected') console.error('[discover] One List failed:', oneListResults.reason);
  if (googleResults.status  === 'rejected') console.error('[discover] Google failed:',  googleResults.reason);

  console.log(`\n[discover] Raw counts — Ontario: ${ontario.length}, OneList: ${oneList.length}, Google: ${google.length}`);

  // ── Step 2: Merge into one map ────────────────────────────────────────────
  console.log('\n[discover] Merging sources...');
  const merged = new Map<string, Partial<Provider>>();

  // ontario.ca is the authoritative base — load first
  mergeInto(merged, ontario, 'ontario.ca');

  // One List enriches with email, phone, coords, age ranges
  // Re-slug One List records using the same slugify to maximize dedup hits
  const oneListReSlugged = oneList.map(p => ({
    ...p,
    id: p.address ? slugify(p.name!, p.address) : p.id!,
  }));
  mergeInto(merged, oneListReSlugged, 'One List');

  // Google adds any stragglers not in official lists
  mergeInto(merged, google, 'Google/YellowPages');

  console.log(`[discover] Total unique providers after merge: ${merged.size}`);

  // ── Step 3: Set accepts_infant based on min_age_months ───────────────────
  for (const p of merged.values()) {
    if (p.min_age_months !== null && p.min_age_months !== undefined) {
      p.accepts_infant = p.min_age_months <= 17;
    }
  }

  // ── Step 4: Geocode missing coordinates ───────────────────────────────────
  // First write what we have, then geocode, then rewrite enriched records
  const providerList = Array.from(merged.values()) as Provider[];
  await geocodeAndEnrich(providerList);
  computeDistances(providerList);

  // ── Step 5: Write all providers to data/providers/ ────────────────────────
  console.log('\n[discover] Writing provider files...');
  let written = 0;
  for (const p of providerList) {
    if (!p.id || !p.name) continue;
    upsertProvider(p as Provider & { id: string; name: string });
    written++;
  }

  // ── Step 6: Summary ───────────────────────────────────────────────────────
  const all = readAllProviders();
  const withCoords    = all.filter(p => p.coordinates).length;
  const withEmail     = all.filter(p => p.email).length;
  const infantFriendly = all.filter(p => p.accepts_infant).length;
  const noCoords      = all.filter(p => !p.coordinates).length;

  console.log('\n=== Discovery Complete ===');
  console.log(`Total providers written : ${written}`);
  console.log(`With GPS coordinates    : ${withCoords}`);
  console.log(`With email address      : ${withEmail}`);
  console.log(`Infant-friendly         : ${infantFriendly}`);
  console.log(`Missing coordinates     : ${noCoords} (will sort to end of apply queue)`);
  console.log('\nRun `npm run report` for a full breakdown.');
}

main().catch(err => {
  console.error('[discover] Fatal error:', err);
  process.exit(1);
});
