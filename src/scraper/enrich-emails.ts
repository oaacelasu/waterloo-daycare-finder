import 'dotenv/config';
import { readAllProviders, upsertProvider } from '../lib/providers.js';
import { Provider } from '../lib/schema.js';

const BASE_URL = 'https://regionofwaterloo.onehsn.com';

interface OneListResult {
  id: number;
  providerName: string;
  email: string;
  providerWebSite?: string;
  civicNumber?: string;
  streetName?: string;
  postalCode?: string;
  phone?: string;
  one_list_url?: string;
}

interface ApiResponse {
  data: OneListResult[];
  recordCount: number;
}

async function searchOneList(query: string): Promise<OneListResult[]> {
  const url = `${BASE_URL}/ux_2_0/ProgramApplicationWizard/GetProviders?providerName=${encodeURIComponent(query)}&startingRecord=0&hideDistanceToProvider=true`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'waterloo-daycare-finder/1.0',
    },
  });
  if (!res.ok) throw new Error(`One List API ${res.status}`);
  const data = (await res.json()) as ApiResponse;
  return data.data ?? [];
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function addressKey(p: { civicNumber?: string; streetName?: string; postalCode?: string }): string {
  return `${p.civicNumber ?? ''} ${p.streetName ?? ''} ${p.postalCode ?? ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
}

function matchScore(local: Provider, remote: OneListResult): number {
  const localName = normalize(local.name);
  const remoteName = normalize(remote.providerName);

  // Exact name match is best
  if (localName === remoteName) return 100;

  // Check address: street number + postal code
  const localAddr = local.address.toLowerCase();
  const localStreetNum = localAddr.match(/^\d+/)?.[0] ?? '';
  const localPostal = local.address.match(/[A-Z]\d[A-Z]\s*\d[A-Z]\d/i)?.[0]?.replace(/\s/g, '').toUpperCase() ?? '';
  const remoteStreetNum = remote.civicNumber ?? '';
  const remotePostal = (remote.postalCode ?? '').replace(/\s/g, '').toUpperCase();

  let score = 0;
  if (localStreetNum && localStreetNum === remoteStreetNum) score += 40;
  if (localPostal && localPostal === remotePostal) score += 40;

  // Name partial match
  const localWords = localName.split(' ').filter(w => w.length > 3);
  const remoteWords = remoteName.split(' ').filter(w => w.length > 3);
  const sharedWords = localWords.filter(w => remoteWords.includes(w));
  if (localWords.length > 0) score += Math.floor((sharedWords.length / localWords.length) * 20);

  return score;
}

function searchKeywords(name: string): string[] {
  // Extract meaningful search terms — avoid generic words
  const stopWords = new Set(['the', 'and', 'for', 'day', 'care', 'child', 'centre', 'center', 'early', 'learning', 'program', 'school', 'extended']);
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 3 && !stopWords.has(w));

  const queries: string[] = [];
  // First try the full unique part of the name
  if (words.length >= 2) queries.push(words.slice(0, 2).join(' '));
  if (words.length >= 1) queries.push(words[0]);
  return [...new Set(queries)];
}

async function findEmail(provider: Provider): Promise<{ email: string; website: string; one_list_url: string } | null> {
  const queries = searchKeywords(provider.name);

  for (const query of queries) {
    let results: OneListResult[] = [];
    try {
      results = await searchOneList(query);
    } catch {
      continue;
    }

    // Score each result and find best match
    let best: { result: OneListResult; score: number } | null = null;
    for (const r of results) {
      if (!r.email?.trim()) continue;
      const score = matchScore(provider, r);
      if (!best || score > best.score) best = { result: r, score };
    }

    if (best && best.score >= 40) {
      const r = best.result;
      return {
        email: r.email.trim(),
        website: r.providerWebSite?.trim() ?? '',
        one_list_url: `${BASE_URL}/ux_2_0/Provider/Details?providerId=${r.id}`,
      };
    }

    await new Promise(resolve => setTimeout(resolve, 350));
  }

  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const limitArg = args.indexOf('--limit');
  const limit = limitArg !== -1 ? parseInt(args[limitArg + 1], 10) : Infinity;
  const dryRun = args.includes('--dry-run');

  const providers = readAllProviders()
    .filter(p => !p.email?.trim())
    .sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));

  const batch = limit === Infinity ? providers : providers.slice(0, limit);

  console.log(`=== One List Email Enrichment ===`);
  console.log(`Providers to search: ${batch.length}`);
  if (dryRun) console.log('[dry-run] No files will be written.\n');

  let found = 0;
  let searched = 0;

  for (const provider of batch) {
    process.stdout.write(`[enrich] ${provider.name} (${provider.distance_km ?? '?'}km)...`);

    const match = await findEmail(provider);
    searched++;

    if (match) {
      console.log(` -> ${match.email}`);
      found++;
      if (!dryRun) {
        upsertProvider({
          ...provider,
          email: match.email,
          website: match.website || provider.website,
          one_list_url: match.one_list_url || provider.one_list_url,
        });
      }
    } else {
      console.log(' -> not found');
    }

    await new Promise(resolve => setTimeout(resolve, 500));
  }

  console.log(`\n=== Enrichment Complete ===`);
  console.log(`Searched: ${searched}`);
  console.log(`Emails found: ${found}`);
  console.log(`New total with email: ${10 + found}`);
}

main().catch(err => {
  console.error('[enrich] Fatal:', err);
  process.exit(1);
});
