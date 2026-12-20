// Fills a THROWAWAY AudioVault backend (never the real one) with fake data. See docs/Redesign-UI-Handoff.md.
// Usage: node docs/redesign-seed.mjs <path to the throwaway .db>   (backend must be up on :3000, scan picks up the audio dir)
import { createRequire } from 'module';
const Database = createRequire(new URL('../backend/package.json', import.meta.url))('better-sqlite3');
const API = 'http://localhost:3000/api';
const j = async (method, path, body) => {
  const r = await fetch(API + path, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
};

await j('POST', '/records/scan');
const { data: recs } = await j('GET', '/records?limit=50');
const byName = Object.fromEntries(recs.map((r) => [r.original_name.replace('.mkv', ''), r]));

// tags: folders + children + loose
const tag = (name, parent_id = null) => j('POST', '/tags', { name, parent_id });
const clienti = await tag('clienti'); const team = await tag('team'); const tipo = await tag('tipo'); const fornitori = await tag('fornitori');
const T = {};
for (const [n, p] of [['acme', clienti], ['borealis', clienti], ['nimbus', clienti], ['platform', team], ['data', team], ['1:1', tipo], ['demo', tipo], ['retro', tipo], ['weekly', tipo], ['hosting', fornitori], ['licenze', fornitori]]) T[n] = (await tag(n, p.id)).id;
T.budget = (await tag('budget')).id; T.sales = (await tag('sales')).id;

const SUM_B = `## Key points\n- The dashboard landed well, especially the per-site view.\n- They asked for **CSV export** and **SSO (Azure AD)** by end of Q1.\n- Concern about load times with more than 50 sites.\n\n## Action items\n- Marco — SSO estimate by Friday\n- Giulia — load test with the customer's dataset\n\n## Decisions\n- Pilot extended to 3 locations from February.`;
const plan = [
  ['2026-12-21 10-02-11', 'Sync settimanale team Platform', 'processing', null, ['platform', 'weekly'], 2832],
  ['2026-12-21 08-30-00', 'Call con Acme – rinnovo contratto', 'transcribing', null, ['acme', 'sales'], 1925],
  ['2026-12-18 16-00-00', '1:1 con Luca', 'done', "## Key points\n- Luca wants to move to the ingestion project from January.\n- Handover over two sprints, pairing on on-call.", ['1:1'], 1720],
  ['2026-12-18 11-15-02', 'Demo cliente Borealis', 'done', SUM_B, ['borealis', 'demo'], 3482],
  ['2026-12-18 09-00-03', null, 'pending', null, [], 751],
  ['2026-12-16 15-00-00', 'Retro sprint 42', 'done', "## Key points\n- Too many interruptions from support: trying a weekly rotation.\n- PR reviews are still the bottleneck.", ['platform', 'retro'], 2470],
  ['2026-12-16 11-30-00', 'Call fornitore hosting', 'error', null, ['hosting'], 1188],
  ['2026-12-16 09-15-00', 'Allineamento budget 2027', 'transcribed', null, ['budget'], 2182],
  ['2026-12-09 14-00-00', 'Demo Nimbus', 'done', "## Key points\n- First look at the product, interest in the reporting module.", ['nimbus', 'demo'], 2400],
  ['2026-12-03 10-00-00', 'Kickoff Borealis', 'done', "## Key points\n- Pilot scope agreed: one site, dashboard only.", ['borealis'], 3000],
];
const db = new Database(process.argv[2]);
for (const [base, title, status, summary, tags, dur] of plan) {
  const r = byName[base];
  if (title) await j('PATCH', `/records/${r.id}`, { suffix: title });
  await j('PATCH', `/records/${r.id}`, { tagIds: tags.map((t) => T[t]) });
  db.prepare('UPDATE records SET status=?, summary=?, transcription=?, duration_seconds=? WHERE id=?').run(
    status, summary, ['done', 'transcribed', 'processing'].includes(status) ? 'Marco: allora, partiamo dal cruscotto. Giulia: sì, la vista per sito è quella che hanno usato di più…\n\nAnna: per noi SSO è un requisito, non un extra.' : null, dur, r.id);
}
const c = {};
for (const [name, role, email] of [['Marco Rossi', 'Project manager', 'marco.rossi@example.com'], ['Giulia Serra', 'QA lead', 'giulia@example.com'], ['Anna Kraus', 'Product owner', 'anna@borealis.example'], ['Luca Bianchi', 'Engineer', 'luca@example.com']]) c[name] = (await j('POST', '/contacts', { name, role, email, phone: null, notes: null })).id;
await j('PATCH', `/records/${byName['2026-12-18 11-15-02'].id}`, { contactIds: [c['Marco Rossi'], c['Giulia Serra'], c['Anna Kraus']] });
await j('PATCH', `/records/${byName['2026-12-18 16-00-00'].id}`, { contactIds: [c['Luca Bianchi']] });
await j('POST', '/projects', { title: 'Borealis — pilota', tag_query: { type: 'group', op: 'or', not: false, children: [{ type: 'tag', tag_id: T.borealis, not: false }] } });
console.log('seeded', recs.length, 'records');
