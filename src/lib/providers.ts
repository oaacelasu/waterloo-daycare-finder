import fs from 'fs';
import path from 'path';
import { Provider, ApplicationStatus, emptyProvider } from './schema.js';

const PROVIDERS_DIR = path.resolve(process.cwd(), 'data/providers');

export function slugify(name: string, address: string): string {
  const normalize = (s: string) =>
    s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const addressLine = address.split(',')[0];
  return `${normalize(name)}-${normalize(addressLine)}`.slice(0, 80);
}

export function readAllProviders(): Provider[] {
  if (!fs.existsSync(PROVIDERS_DIR)) return [];
  return fs
    .readdirSync(PROVIDERS_DIR)
    .filter(f => f.endsWith('.json') && f !== '.gitkeep')
    .map(f => JSON.parse(fs.readFileSync(path.join(PROVIDERS_DIR, f), 'utf-8')) as Provider);
}

export function readProvider(id: string): Provider | null {
  const file = path.join(PROVIDERS_DIR, `${id}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as Provider;
}

export function upsertProvider(incoming: Partial<Provider> & { id: string; name: string }): void {
  const file = path.join(PROVIDERS_DIR, `${incoming.id}.json`);
  const existing = readProvider(incoming.id) ?? emptyProvider(incoming.id);

  const merged: Provider = {
    ...existing,
    ...incoming,
    // never downgrade an application status that has already progressed
    application_status:
      existing.application_status !== 'not_started'
        ? existing.application_status
        : (incoming.application_status ?? 'not_started'),
    applied_at: existing.applied_at ?? incoming.applied_at ?? null,
    sources: Array.from(new Set([...existing.sources, ...(incoming.sources ?? [])])),
    last_updated: new Date().toISOString().split('T')[0],
  };

  fs.mkdirSync(PROVIDERS_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(merged, null, 2));
}

export function updateStatus(
  id: string,
  status: ApplicationStatus,
  notes?: string
): void {
  const provider = readProvider(id);
  if (!provider) throw new Error(`Provider not found: ${id}`);
  provider.application_status = status;
  if (status === 'applied' && !provider.applied_at) {
    provider.applied_at = new Date().toISOString().split('T')[0];
  }
  if (notes) provider.notes = notes;
  provider.last_updated = new Date().toISOString().split('T')[0];
  fs.writeFileSync(path.join(PROVIDERS_DIR, `${id}.json`), JSON.stringify(provider, null, 2));
}
