import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import { Provider, ProviderType } from '../../lib/schema.js';
import { slugify } from '../../lib/providers.js';

const EXCEL_URL =
  'https://data.ontario.ca/dataset/7efd8b4b-cc63-4337-a551-c940a346605b/resource/2b81313c-9ada-4680-abba-4470ec386a2e/download/child_care_facilities_open_data_mar_2026_.xlsx';
const RAW_PATH = path.resolve(process.cwd(), 'data/raw/ontario_childcare.xlsx');

interface OntarioRow {
  'Licensee Name': string;
  'Program Type Desc': string;
  'CMSM  DSSAB Name': string;
  'Child Care Site Name': string;
  'Licence Number': string;
  'Program Option': string;
  'Licence Status': string;
  'Language of Service Desc': string;
  'Street Number': string | number;
  'Street Name': string;
  'Street Type'?: string;
  City: string;
  Province: string;
  'Postal Code': string;
}

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, res => {
      if (res.statusCode === 302 || res.statusCode === 301) {
        https.get(res.headers.location!, r => r.pipe(file));
      } else {
        res.pipe(file);
      }
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', reject);
  });
}

function toProviderType(programType: string): ProviderType {
  if (programType.toLowerCase().includes('home')) return 'homecare';
  return 'licensed-daycare';
}

function buildAddress(row: OntarioRow): string {
  const parts = [
    String(row['Street Number'] || '').trim(),
    row['Street Name']?.trim(),
    row['Street Type']?.trim(),
  ].filter(Boolean);
  return `${parts.join(' ')}, ${row.City}, ${row.Province} ${row['Postal Code']}`;
}

export async function scrapeOntario(): Promise<Partial<Provider>[]> {
  if (!fs.existsSync(RAW_PATH)) {
    console.log('[ontario] Downloading dataset...');
    fs.mkdirSync(path.dirname(RAW_PATH), { recursive: true });
    await downloadFile(EXCEL_URL, RAW_PATH);
    console.log('[ontario] Download complete.');
  } else {
    console.log('[ontario] Using cached dataset.');
  }

  const wb = XLSX.readFile(RAW_PATH);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<OntarioRow>(ws);

  const waterloo = rows.filter(
    r =>
      r['CMSM  DSSAB Name'] === 'Regional Municipality of Waterloo' &&
      r['Licence Status'] === 'Active'
  );

  console.log(`[ontario] Found ${waterloo.length} active providers in Waterloo Region.`);

  return waterloo.map(row => {
    const address = buildAddress(row);
    const name = (row['Child Care Site Name'] || row['Licensee Name']).trim();
    const id = slugify(name, address);
    return {
      id,
      name,
      type: toProviderType(row['Program Type Desc']),
      address,
      phone: '',
      email: '',
      website: '',
      one_list_url: '',
      accepts_infant: true,
      sources: ['ontario.ca'],
      notes: `Program: ${row['Program Option'] || ''}. Language: ${row['Language of Service Desc'] || ''}`.trim(),
    } satisfies Partial<Provider> & { id: string; name: string };
  });
}
