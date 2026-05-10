import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { readAllProviders, updateStatus } from '../lib/providers.js';
import { Provider } from '../lib/schema.js';
import { sendMail } from './mailer.js';

const TEMPLATE_PATH = path.resolve(process.cwd(), 'src/mailer/templates/inquiry.txt');

function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);
}

function loadTemplate(): { subject: string; body: string } {
  const raw = fs.readFileSync(TEMPLATE_PATH, 'utf-8');
  const lines = raw.split('\n');
  const subjectLine = lines.find(l => l.startsWith('Subject:'));
  const subject = subjectLine?.replace('Subject:', '').trim() ?? 'Infant Care Inquiry';
  const body = lines.filter(l => !l.startsWith('Subject:')).join('\n').trim();
  return { subject, body };
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  const d = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

// Derive a short organization name from a list of provider names.
// If they share a common prefix (e.g. "YMCA of Three Rivers Child Care"),
// use that. Otherwise fall back to the first provider's name.
function orgName(names: string[]): string {
  if (names.length === 1) return names[0];
  const words = names[0].split(' ');
  let common = words.length;
  for (const name of names.slice(1)) {
    const w = name.split(' ');
    let match = 0;
    while (match < common && match < w.length && words[match] === w[match]) match++;
    common = match;
  }
  const prefix = words.slice(0, common).join(' ').replace(/[-|,]+$/, '').trim();
  return prefix.length > 4 ? prefix : names[0];
}

// Build the "programs line" that lists which specific programs we're inquiring about.
function programsLine(names: string[], lang: 'en' | 'fr'): string {
  if (names.length === 1) {
    return lang === 'en'
      ? `We are specifically interested in your **${names[0]}** program.`
      : `Nous nous intéressons particulièrement à votre programme **${names[0]}**.`;
  }
  const list = names.map(n => `  • ${n}`).join('\n');
  return lang === 'en'
    ? `We are writing about the following programs you coordinate:\n${list}`
    : `Nous vous écrivons au sujet des programmes suivants que vous coordonnez :\n${list}`;
}

// Group providers by normalized email address.
function groupByEmail(providers: Provider[]): Map<string, Provider[]> {
  const groups = new Map<string, Provider[]>();
  for (const p of providers) {
    const key = p.email!.trim().toLowerCase();
    const existing = groups.get(key) ?? [];
    existing.push(p);
    groups.set(key, existing);
  }
  return groups;
}

async function main() {
  const args = process.argv.slice(2);
  const limitArg = args.indexOf('--limit');
  const limit = limitArg !== -1 ? parseInt(args[limitArg + 1], 10) : Infinity;
  const dryRun = args.includes('--dry-run');
  const maxDistArg = args.indexOf('--max-km');
  const maxKm = maxDistArg !== -1 ? parseFloat(args[maxDistArg + 1]) : Infinity;

  const baseVars = {
    baby_name: process.env.BABY_NAME ?? '',
    baby_dob: formatDate(process.env.BABY_DOB ?? ''),
    care_start: formatDate(process.env.BABY_CARE_START ?? ''),
    mother_name: process.env.MOTHER_NAME ?? '',
    father_name: process.env.FATHER_NAME ?? '',
    mother_email: process.env.MOTHER_EMAIL ?? '',
    father_email: process.env.FATHER_EMAIL ?? '',
    contact_phone: process.env.CONTACT_PHONE ?? '',
  };

  const { subject: rawSubject, body: rawBody } = loadTemplate();

  const eligible = readAllProviders()
    .filter(p => p.email?.trim())
    .filter(p => p.application_status === 'not_started')
    .filter(p => (p.distance_km ?? 999) <= maxKm)
    .sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));

  // Group by email — one email sent per unique address
  const groups = groupByEmail(eligible);

  // Apply --limit to the number of emails (groups), not individual providers
  const allGroups = [...groups.entries()];
  const batchGroups = limit === Infinity ? allGroups : allGroups.slice(0, limit);

  const totalProviders = eligible.length;
  const totalEmails = groups.size;

  console.log(`=== Daycare Application Run ===`);
  console.log(`Providers to contact : ${totalProviders}`);
  console.log(`Unique emails to send: ${totalEmails}`);
  if (batchGroups.length < totalEmails) console.log(`This batch            : ${batchGroups.length} emails`);
  if (dryRun) console.log('[dry-run] No emails will be sent.\n');

  let sent = 0;
  let failed = 0;

  for (const [email, providers] of batchGroups) {
    const names = providers.map(p => p.name);
    const minDist = Math.min(...providers.map(p => p.distance_km ?? 999));
    const org = orgName(names);

    const vars = {
      ...baseVars,
      org_name: org,
      programs_line_en: programsLine(names, 'en'),
      programs_line_fr: programsLine(names, 'fr'),
    };

    const subject = renderTemplate(rawSubject, vars);
    const body = renderTemplate(rawBody, vars);

    const label = names.length > 1
      ? `${org} [${names.length} programs]`
      : names[0];

    process.stdout.write(`[apply] ${label} (${minDist}km) <${email}>...`);

    if (!dryRun) {
      try {
        await sendMail({ to: email, subject, text: body });
        for (const p of providers) updateStatus(p.id, 'applied');
        console.log(` sent ✓`);
        sent++;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.log(` FAILED: ${msg}`);
        failed++;
      }
      await new Promise(r => setTimeout(r, 1200));
    } else {
      if (names.length > 1) {
        console.log(` (dry-run) — covers: ${names.join(' | ')}`);
      } else {
        console.log(` (dry-run)`);
      }
      sent++;
    }
  }

  console.log(`\n=== Apply Complete ===`);
  console.log(`Emails sent: ${sent}`);
  if (!dryRun && failed > 0) console.log(`Failed: ${failed}`);
  console.log(`\nRun 'npm run monitor' to check for replies.`);
}

main().catch(err => {
  console.error('[apply] Fatal:', err);
  process.exit(1);
});
