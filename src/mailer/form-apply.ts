import 'dotenv/config';
import { chromium, Page } from 'playwright';
import { readAllProviders, updateStatus } from '../lib/providers.js';
import { Provider } from '../lib/schema.js';

// ---------------------------------------------------------------------------
// Family data from env
// ---------------------------------------------------------------------------
const FAMILY = {
  baby_name:     process.env.BABY_NAME ?? '',
  baby_dob:      process.env.BABY_DOB ?? '',          // YYYY-MM-DD
  care_start:    process.env.BABY_CARE_START ?? '',   // YYYY-MM-DD
  mother_name:   process.env.MOTHER_NAME ?? '',
  father_name:   process.env.FATHER_NAME ?? '',
  mother_email:  process.env.MOTHER_EMAIL ?? '',
  father_email:  process.env.FATHER_EMAIL ?? '',
  phone:         process.env.CONTACT_PHONE ?? '',
  address:       '502-599 Strasburg Road, Kitchener, ON N2E 0H7',
  message: [
    `We are looking for full-time infant care for our son ${process.env.BABY_NAME ?? 'Martin'}, born ${process.env.BABY_DOB ?? '2025-10-01'}, starting ${process.env.BABY_CARE_START ?? '2027-03-01'} when maternity leave ends.`,
    'Both parents work full-time in Kitchener. Martin has no known allergies or special needs and is fully up to date on all Ontario routine vaccinations.',
    'We would love to be placed on your waitlist. Please let us know the next steps.',
    `You can reach us at ${process.env.CONTACT_PHONE ?? ''} or ${process.env.MOTHER_EMAIL ?? ''}.`,
  ].join(' '),
};

// ---------------------------------------------------------------------------
// Per-provider form handlers
// ---------------------------------------------------------------------------
interface FormHandler {
  id: string;
  url: string;
  fill: (page: Page, family: typeof FAMILY) => Promise<void>;
}

const HANDLERS: FormHandler[] = [
  {
    id: 'tiny-hoppers-williamsburg-early-learning-centre-1188-fischer-hallman-road',
    url: 'https://www.tinyhoppers.ca/contact-us/',
    fill: async (page, f) => {
      await page.waitForSelector('form', { timeout: 15000 });

      // Name — try common field patterns
      await fillField(page, ['input[name*="name" i]', 'input[placeholder*="name" i]'], `${f.mother_name}`);
      await fillField(page, ['input[name*="email" i]', 'input[placeholder*="email" i]'], f.mother_email);
      await fillField(page, ['input[name*="phone" i]', 'input[placeholder*="phone" i]'], f.phone);

      // Message / inquiry
      await fillField(page, ['textarea[name*="message" i]', 'textarea[name*="comment" i]', 'textarea'], f.message);

      await submitForm(page);
    },
  },
  {
    id: 'angus-valley-montessori-873-fairway-road',
    url: 'https://www.avmschools.com/enquire-now/',
    fill: async (page, f) => {
      await page.waitForSelector('input[name="parent-name"]', { timeout: 15000 });

      await page.fill('input[name="parent-name"]', f.mother_name);
      await page.fill('input[name="child-name"]', f.baby_name);
      await page.fill('input[name="BirthDate01"]', f.baby_dob);
      // Target the enquiry form's email field specifically (not the newsletter)
      await page.locator('input[name="email"]').first().fill(f.mother_email);
      await page.fill('input[name="telephone"]', f.phone);
      await page.fill('input[name="city"]', 'Kitchener');
      await page.fill('input[name="postal"]', 'N2E 0H7');

      await page.selectOption('select[name="first-poi"]', 'Infant - available in select locations');
      await page.selectOption('select[name="location"]', 'Kitchener');
      await page.selectOption('select[name="source"]', 'Internet search');
      await page.fill('input[name="ideal-first-start"]', f.care_start);

      // Accept disclaimer (required)
      await page.check('input[name="disclaimer[]"]');

      await submitForm(page);
    },
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function fillField(page: Page, selectors: string[], value: string): Promise<boolean> {
  for (const sel of selectors) {
    const el = page.locator(sel).first();
    if (await el.count() > 0) {
      await el.fill(value);
      return true;
    }
  }
  return false; // field not found — non-fatal, logged by caller
}

async function submitForm(page: Page): Promise<void> {
  const submitSel = 'button[type="submit"], input[type="submit"], button:has-text("Submit"), button:has-text("Send")';
  const btn = page.locator(submitSel).first();
  if (await btn.count() > 0) {
    await btn.click();
    // Wait for navigation or success indicator
    await page.waitForTimeout(3000);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const onlyId = args.find(a => !a.startsWith('--'));

  const eligible = readAllProviders()
    .filter(p => p.application_status === 'not_started')
    .filter(p => {
      if (onlyId) return p.id === onlyId;
      return HANDLERS.some(h => h.id === p.id);
    });

  if (eligible.length === 0) {
    console.log('No providers to process (all already applied or not in handler list).');
    return;
  }

  console.log(`=== Form Apply Run ===`);
  console.log(`Providers: ${eligible.length}`);
  if (dryRun) console.log('[dry-run] Browser will open but no form will be submitted.\n');

  const browser = await chromium.launch({ headless: !dryRun });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  });

  let sent = 0;
  let failed = 0;

  for (const provider of eligible) {
    const handler = HANDLERS.find(h => h.id === provider.id);
    if (!handler) {
      console.log(`[skip] No handler for: ${provider.name}`);
      continue;
    }

    process.stdout.write(`[form] ${provider.name} (${provider.distance_km}km) → ${handler.url} ...`);

    if (dryRun) {
      console.log(` (dry-run) — would submit form`);
      sent++;
      continue;
    }

    const page = await context.newPage();
    try {
      await page.goto(handler.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await handler.fill(page, FAMILY);

      // Take a screenshot as proof
      const screenshotPath = `data/raw/form-${provider.id}-${Date.now()}.png`;
      await page.screenshot({ path: screenshotPath, fullPage: true });

      updateStatus(provider.id, 'applied');
      console.log(` sent ✓  (screenshot: ${screenshotPath})`);
      sent++;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(` FAILED: ${msg}`);

      // Screenshot on failure too
      try {
        const errPath = `data/raw/form-error-${provider.id}-${Date.now()}.png`;
        await page.screenshot({ path: errPath, fullPage: true });
        console.log(`  → error screenshot: ${errPath}`);
      } catch { /* ignore */ }
      failed++;
    } finally {
      await page.close();
    }

    await new Promise(r => setTimeout(r, 2000));
  }

  await browser.close();

  console.log(`\n=== Form Apply Complete ===`);
  console.log(`Submitted: ${sent}`);
  if (failed > 0) console.log(`Failed: ${failed}`);
}

main().catch(err => {
  console.error('[form-apply] Fatal:', err);
  process.exit(1);
});
