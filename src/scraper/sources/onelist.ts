import { Provider, ProviderType } from '../../lib/schema.js';
import { slugify } from '../../lib/providers.js';

const BASE_URL = 'https://regionofwaterloo.onehsn.com';
const PAGE_SIZE = 10;

interface OneListProgram {
  id: number;
  programName: string;
  programAgeMonthStart: number | null;
  programAgeMonthEnd: number | null;
  programRatePerDay: number | null;
}

interface OneListProvider {
  id: number;
  providerName: string;
  lat: number;
  lng: number;
  isHomeProvider: boolean;
  subsidy: boolean;
  specialNeeds: boolean;
  providerType: string;
  phone: string;
  email: string;
  providerWebSite?: string;
  providerDesc?: string;
  programs: OneListProgram[];
  Hours?: string;
  MonthsOfOperation?: string;
  civicNumber?: string;
  streetName?: string;
  municipalityName?: string;
  provinceName?: string;
  postalCode?: string;
  NCPLowerFeesFlag?: boolean;
}

interface ApiResponse {
  data: OneListProvider[];
  recordCount: number;
}

async function fetchPage(startingRecord: number): Promise<ApiResponse> {
  const url = `${BASE_URL}/ux_2_0/ProgramApplicationWizard/GetProviders?providerName=&startingRecord=${startingRecord}&hideDistanceToProvider=true`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; daycare-finder)',
      Referer: `${BASE_URL}/ux_2_0/Landing/FindChildCare`,
    },
  });
  if (!res.ok) throw new Error(`One List API ${res.status}: ${url}`);
  return res.json() as Promise<ApiResponse>;
}

async function fetchAllProviders(): Promise<OneListProvider[]> {
  const first = await fetchPage(0);
  const total = first.recordCount;
  const all: OneListProvider[] = [...first.data];

  process.stdout.write(`[onelist] Total: ${total} providers. Fetching...`);

  let startingRecord = PAGE_SIZE;
  while (startingRecord < total) {
    process.stdout.write(`\r[onelist] Fetched ${all.length}/${total}...`);
    const page = await fetchPage(startingRecord);
    all.push(...page.data);
    startingRecord += PAGE_SIZE;
    await new Promise(r => setTimeout(r, 250));
  }
  console.log(`\r[onelist] Fetched ${all.length}/${total} providers.`);
  return all;
}

function toProviderType(p: OneListProvider): ProviderType {
  if (p.isHomeProvider || p.providerType?.toLowerCase().includes('home')) return 'homecare';
  return 'licensed-daycare';
}

function buildAddress(p: OneListProvider): string {
  const parts = [
    [p.civicNumber, p.streetName].filter(Boolean).join(' '),
    p.municipalityName,
    p.provinceName,
    p.postalCode,
  ].filter(Boolean);
  return parts.join(', ');
}

function infantProgram(programs: OneListProgram[]): OneListProgram | undefined {
  return programs.find(
    pg => pg.programAgeMonthStart !== null && (pg.programAgeMonthStart ?? 99) <= 17
  );
}

function lowestMinAge(programs: OneListProgram[]): number | null {
  const ages = programs.map(p => p.programAgeMonthStart).filter((a): a is number => a !== null);
  return ages.length ? Math.min(...ages) : null;
}

function highestMaxAge(programs: OneListProgram[]): number | null {
  const ages = programs.map(p => p.programAgeMonthEnd).filter((a): a is number => a !== null);
  return ages.length ? Math.max(...ages) : null;
}

function estimatedMonthlyFee(programs: OneListProgram[]): number | null {
  const rates = programs.map(p => p.programRatePerDay).filter((r): r is number => r !== null && r > 0);
  if (!rates.length) return null;
  const avgDaily = rates.reduce((a, b) => a + b, 0) / rates.length;
  return Math.round(avgDaily * 21); // ~21 working days/month
}

export async function scrapeOneList(): Promise<Partial<Provider>[]> {
  console.log('[onelist] Calling GetProviders API...');
  const raw = await fetchAllProviders();

  return raw.map(p => {
    const address = buildAddress(p);
    const id = slugify(p.providerName, address || String(p.id));
    const infant = infantProgram(p.programs ?? []);

    return {
      id,
      name: p.providerName,
      type: toProviderType(p),
      address,
      coordinates: p.lat && p.lng ? { lat: p.lat, lng: p.lng } : null,
      phone: p.phone ?? '',
      email: p.email ?? '',
      website: p.providerWebSite ?? '',
      one_list_url: `${BASE_URL}/ux_2_0/Provider/Details?providerId=${p.id}`,
      accepts_infant: !!infant,
      min_age_months: lowestMinAge(p.programs ?? []),
      max_age_months: highestMaxAge(p.programs ?? []),
      monthly_fee_estimate: estimatedMonthlyFee(p.programs ?? []),
      subsidy_available: p.subsidy ?? null,
      sources: ['one-list'],
      notes: [
        p.Hours ? `Hours: ${p.Hours}` : '',
        p.MonthsOfOperation ? `Months: ${p.MonthsOfOperation}` : '',
        p.specialNeeds ? 'Special needs.' : '',
        p.NCPLowerFeesFlag ? 'CWELCC.' : '',
        infant ? `Infant program: ${infant.programName} (${infant.programAgeMonthStart}–${infant.programAgeMonthEnd} months).` : '',
      ].filter(Boolean).join(' '),
    } satisfies Partial<Provider> & { id: string; name: string };
  });
}
