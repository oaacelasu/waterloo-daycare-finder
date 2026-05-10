import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { readAllProviders } from '../lib/providers.js';
import { Provider, ApplicationStatus } from '../lib/schema.js';

const OUT_PATH = path.resolve(process.cwd(), 'report.html');

const STATUS_BADGE: Record<ApplicationStatus, string> = {
  not_started:    '<span class="badge gray">Not started</span>',
  applied:        '<span class="badge blue">Applied</span>',
  waitlisted:     '<span class="badge yellow">Waitlisted</span>',
  needs_more_info:'<span class="badge orange">More info needed</span>',
  rejected:       '<span class="badge red">Rejected</span>',
  accepted:       '<span class="badge green">Accepted ✓</span>',
};

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function providerRow(p: Provider): string {
  const link = p.website || p.one_list_url || '';
  const nameCell = link
    ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(p.name)}</a>`
    : esc(p.name);
  const addr = p.address.split(',').slice(0, 2).join(',').trim();
  const dist = p.distance_km != null ? `${p.distance_km} km` : '—';
  const type = p.type === 'homecare' ? 'Home' : 'Centre';
  const subsidy = p.subsidy_available ? '✓' : '—';
  const emailCell = p.email
    ? `<a href="mailto:${esc(p.email)}" title="${esc(p.email)}">✓</a>`
    : '—';
  const webCell = p.website ? `<a href="${esc(p.website)}" target="_blank" title="${esc(p.website)}">✓</a>` : '—';
  const badge = STATUS_BADGE[p.application_status] ?? STATUS_BADGE.not_started;
  const appliedAt = p.applied_at ? `<br><small>${p.applied_at}</small>` : '';

  return `<tr data-status="${p.application_status}" data-dist="${p.distance_km ?? 9999}">
    <td>${nameCell}<br><small class="addr">${esc(addr)}</small></td>
    <td class="num">${dist}</td>
    <td>${type}</td>
    <td class="center">${subsidy}</td>
    <td class="center">${emailCell}</td>
    <td class="center">${webCell}</td>
    <td>${badge}${appliedAt}</td>
  </tr>`;
}

function buildHtml(providers: Provider[]): string {
  const sorted = [...providers].sort((a, b) => (a.distance_km ?? 999) - (b.distance_km ?? 999));
  const rows = sorted.map(providerRow).join('\n');

  const total       = providers.length;
  const withEmail   = providers.filter(p => p.email).length;
  const applied     = providers.filter(p => p.application_status === 'applied').length;
  const waitlisted  = providers.filter(p => p.application_status === 'waitlisted').length;
  const accepted    = providers.filter(p => p.application_status === 'accepted').length;
  const notStarted  = providers.filter(p => p.application_status === 'not_started').length;
  const generated   = new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Waterloo Daycare Finder — Dashboard</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f5f7; color: #1d1d1f; padding: 24px; }
    h1 { font-size: 1.6rem; margin-bottom: 4px; }
    .subtitle { color: #6e6e73; font-size: .9rem; margin-bottom: 24px; }

    .stats { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 24px; }
    .stat-card { background: white; border-radius: 12px; padding: 14px 20px; min-width: 130px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
    .stat-card .num { font-size: 2rem; font-weight: 700; line-height: 1; }
    .stat-card .label { font-size: .78rem; color: #6e6e73; margin-top: 4px; }
    .stat-card.green .num { color: #34c759; }
    .stat-card.blue .num  { color: #007aff; }
    .stat-card.yellow .num{ color: #ff9f0a; }

    .filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
    .filter-btn { border: 1.5px solid #d1d1d6; border-radius: 20px; padding: 5px 14px; font-size: .85rem; cursor: pointer; background: white; transition: all .15s; }
    .filter-btn.active { background: #007aff; color: white; border-color: #007aff; }
    .filter-btn:hover:not(.active) { border-color: #007aff; color: #007aff; }

    .table-wrap { background: white; border-radius: 16px; box-shadow: 0 1px 3px rgba(0,0,0,.08); overflow: hidden; }
    table { width: 100%; border-collapse: collapse; font-size: .88rem; }
    thead { background: #f5f5f7; }
    th { padding: 12px 14px; text-align: left; font-weight: 600; font-size: .8rem; color: #6e6e73; text-transform: uppercase; letter-spacing: .04em; cursor: pointer; user-select: none; }
    th:hover { color: #007aff; }
    td { padding: 10px 14px; border-top: 1px solid #f0f0f0; vertical-align: middle; }
    tr:hover td { background: #f9f9fb; }
    td a { color: #007aff; text-decoration: none; }
    td a:hover { text-decoration: underline; }
    .addr { color: #6e6e73; }
    .num { font-variant-numeric: tabular-nums; }
    .center { text-align: center; }
    small { font-size: .78rem; color: #6e6e73; }

    .badge { display: inline-block; padding: 2px 10px; border-radius: 10px; font-size: .78rem; font-weight: 600; }
    .badge.gray   { background: #f0f0f0; color: #6e6e73; }
    .badge.blue   { background: #e3f0ff; color: #007aff; }
    .badge.yellow { background: #fff5e0; color: #c07000; }
    .badge.orange { background: #fff0e0; color: #c06000; }
    .badge.red    { background: #ffe5e5; color: #d00; }
    .badge.green  { background: #e5f8ea; color: #1a7f37; }

    .hidden { display: none; }
    .no-results { text-align: center; padding: 40px; color: #6e6e73; }
  </style>
</head>
<body>
  <h1>🍼 Waterloo Daycare Finder</h1>
  <p class="subtitle">Martin Acelas Sabogal · Care start: March 2027 · Generated ${esc(generated)}</p>

  <div class="stats">
    <div class="stat-card"><div class="num">${total}</div><div class="label">Total providers</div></div>
    <div class="stat-card"><div class="num">${withEmail}</div><div class="label">With email</div></div>
    <div class="stat-card blue"><div class="num">${applied}</div><div class="label">Applied</div></div>
    <div class="stat-card yellow"><div class="num">${waitlisted}</div><div class="label">Waitlisted</div></div>
    <div class="stat-card green"><div class="num">${accepted}</div><div class="label">Accepted</div></div>
    <div class="stat-card"><div class="num">${notStarted}</div><div class="label">Not started</div></div>
  </div>

  <div class="filters">
    <button class="filter-btn active" data-filter="all">All (${total})</button>
    <button class="filter-btn" data-filter="not_started">Not started (${notStarted})</button>
    <button class="filter-btn" data-filter="applied">Applied (${applied})</button>
    <button class="filter-btn" data-filter="waitlisted">Waitlisted (${waitlisted})</button>
    <button class="filter-btn" data-filter="accepted">Accepted (${accepted})</button>
    <button class="filter-btn" data-filter="rejected">Rejected</button>
  </div>

  <div class="table-wrap">
    <table id="providers-table">
      <thead>
        <tr>
          <th data-col="name">Provider</th>
          <th data-col="dist" class="sorted-asc">Distance ↑</th>
          <th data-col="type">Type</th>
          <th data-col="subsidy" class="center">Subsidy</th>
          <th data-col="email" class="center">Email</th>
          <th data-col="web" class="center">Website</th>
          <th data-col="status">Status</th>
        </tr>
      </thead>
      <tbody id="tbody">
        ${rows}
      </tbody>
    </table>
    <p class="no-results hidden" id="no-results">No providers match this filter.</p>
  </div>

  <script>
    const tbody = document.getElementById('tbody');
    const noResults = document.getElementById('no-results');
    const rows = Array.from(tbody.querySelectorAll('tr'));
    let currentFilter = 'all';
    let sortCol = 'dist';
    let sortAsc = true;

    function applyFilter() {
      let visible = 0;
      rows.forEach(r => {
        const show = currentFilter === 'all' || r.dataset.status === currentFilter;
        r.classList.toggle('hidden', !show);
        if (show) visible++;
      });
      noResults.classList.toggle('hidden', visible > 0);
    }

    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.filter;
        applyFilter();
      });
    });

    document.querySelectorAll('th[data-col]').forEach(th => {
      th.addEventListener('click', () => {
        const col = th.dataset.col;
        if (sortCol === col) { sortAsc = !sortAsc; } else { sortCol = col; sortAsc = true; }
        document.querySelectorAll('th').forEach(t => t.textContent = t.textContent.replace(/ [↑↓]$/, ''));
        th.textContent = th.textContent + (sortAsc ? ' ↑' : ' ↓');

        const sorted = [...rows].sort((a, b) => {
          let av, bv;
          if (col === 'dist') {
            av = parseFloat(a.dataset.dist); bv = parseFloat(b.dataset.dist);
            return sortAsc ? av - bv : bv - av;
          }
          av = a.cells[['name','dist','type','subsidy','email','web','status'].indexOf(col)]?.textContent ?? '';
          bv = b.cells[['name','dist','type','subsidy','email','web','status'].indexOf(col)]?.textContent ?? '';
          return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
        sorted.forEach(r => tbody.appendChild(r));
        applyFilter();
      });
    });
  </script>
</body>
</html>`;
}

async function main() {
  const providers = readAllProviders();
  const html = buildHtml(providers);
  fs.writeFileSync(OUT_PATH, html);
  console.log(`Report generated: ${OUT_PATH}`);
  console.log(`Open with: open report.html`);

  // Summary to console too
  const applied   = providers.filter(p => p.application_status === 'applied').length;
  const withEmail = providers.filter(p => p.email).length;
  console.log(`\nTotal: ${providers.length} | With email: ${withEmail} | Applied: ${applied}`);
}

main().catch(err => {
  console.error('[report] Fatal:', err);
  process.exit(1);
});
