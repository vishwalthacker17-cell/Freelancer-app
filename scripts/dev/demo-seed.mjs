// DEMO SEED for the LOCAL MOCK BACKEND only (scripts/dev/mock-supabase.mjs). Never point it at a real Supabase project:
// it refuses any URL that is not 127.0.0.1 / localhost.
//
//   node scripts/dev/mock-supabase.mjs        (terminal 1)
//   npm run demo:seed                         (terminal 2: resets the mock and loads the demo data)
//
// Step 1 asks the mock to create the fictional people, companies and jobs (/__admin/demo-base). Step 2 drives the SAME RPCs the app
// uses (apply, open, shortlist, reject, hire, activate, tasks, milestone, brief upload, deliverable versions, review, messages) with
// each demo user's own session, so status history, snapshots, activity and notifications come from the normal code paths.
// Everything is fictional and labelled "(demo)". No reviews, ratings or payment records are created.
import { randomUUID } from 'node:crypto';

const BASE = process.env.MOCK_URL ?? 'http://127.0.0.1:54329';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) {
  console.error('demo-seed only runs against the local mock backend.');
  process.exit(1);
}
const KEY = 'sb_publishable_LOCALMOCK';

async function call(method, path, { token, body, raw, type, prefer } = {}) {
  const headers = { apikey: KEY };
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (raw) headers['content-type'] = type;
  if (prefer) headers.prefer = prefer;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} -> ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const rpc = (token, name, body) => call('POST', `/rest/v1/rpc/${name}`, { token, body });
async function login(email, password) {
  const s = await call('POST', '/auth/v1/token?grant_type=password', { body: { email, password } });
  return { token: s.access_token, id: s.user.id };
}

/** Same tiny synthetic PDF as the mock (the demo brief). */
function demoPdf(lines) {
  const esc = (s) => String(s).replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '-');
  const stream = ['BT /F1 14 Tf 56 760 Td 18 TL', ...lines.map((l) => `(${esc(l)}) Tj T*`), 'ET'].join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

async function main() {
  const base = await call('GET', '/__admin/demo-base');
  const pw = base.password;
  const [asha, ravi, neha, arjun, kavya, north] = await Promise.all(
    [base.freelancers.asha, base.freelancers.ravi, base.freelancers.neha, base.freelancers.arjun, base.freelancers.kavya, base.companies.a].map((e) => login(e, pw)),
  );
  const J = base.jobs;

  // One job with applicants in every pre-hire status: Applied, Viewed, Shortlisted, Rejected.
  const appKavya = await rpc(kavya.token, 'apply_to_job', { p_job_id: J.onboarding, p_note: 'I have designed onboarding for two student projects (demo).' });
  const appArjun = await rpc(arjun.token, 'apply_to_job', { p_job_id: J.onboarding });
  const appRavi = await rpc(ravi.token, 'apply_to_job', { p_job_id: J.onboarding, p_note: 'Developer who also designs; happy to share Figma work (demo).' });
  const appNeha = await rpc(neha.token, 'apply_to_job', { p_job_id: J.onboarding });
  for (const id of [appArjun, appRavi, appNeha]) await rpc(north.token, 'open_application', { p_application_id: id });
  await rpc(north.token, 'update_application_status', { p_application_id: appRavi, p_to: 'shortlisted' });
  await rpc(north.token, 'update_application_status', { p_application_id: appNeha, p_to: 'rejected', p_reason: 'We chose candidates with more mobile app work for this role (demo).' });
  await rpc(ravi.token, 'apply_to_job', { p_job_id: J.react, p_note: 'React and TypeScript daily (demo).' });

  // One hired application with an active workroom (Asha on the bakery job).
  const appAsha = await rpc(asha.token, 'apply_to_job', { p_job_id: J.bakery, p_note: 'I love small-business branding; see my café case study (demo).' });
  await rpc(north.token, 'open_application', { p_application_id: appAsha });
  await rpc(north.token, 'update_application_status', { p_application_id: appAsha, p_to: 'shortlisted' });
  const project = await rpc(north.token, 'hire_applicant', { p_application_id: appAsha });
  await rpc(north.token, 'set_project_state', { p_project_id: project, p_to: 'active' });

  const rest = (token, table, body, prefer) => call('POST', `/rest/v1/${table}`, { token, body, prefer });
  await rest(north.token, 'project_milestones', { project_id: project, title: 'Logo and menu board approved (demo)', expected_output: 'Approved logo files and menu board PDF', due_date: inDays(10), amount_paise: 1200000, terms_note: 'Agreed term only (demo). This app does not hold or move money.', created_by: north.id });
  const [ms] = await rpc(north.token, 'list_project_milestones', { p_project: project });
  for (const t of [
    { title: 'Share three logo directions (demo)', description: 'Rough sketches are fine for the first round.', priority: 'high', due: 3 },
    { title: 'Draft the menu board layout (demo)', description: 'Use the prices in the brief PDF.', priority: 'normal', due: 6 },
    { title: 'Prepare two social posts (demo)', description: 'Square format, Hindi and English captions.', priority: 'low', due: 9 },
  ]) await rest(north.token, 'project_tasks', { project_id: project, title: t.title, description: t.description, assignee_id: asha.id, due_date: inDays(t.due), priority: t.priority, milestone_id: ms?.id ?? null, created_by: north.id });
  const tasks = await rpc(asha.token, 'list_project_tasks', { p_project: project });
  const first = tasks.find((t) => t.title.startsWith('Share three'));
  const second = tasks.find((t) => t.title.startsWith('Draft the menu'));
  const patch = (token, id, body) => call('PATCH', `/rest/v1/project_tasks?id=eq.${id}`, { token, body });
  for (const s of ['in_progress', 'in_review']) await patch(asha.token, first.id, { status: s });
  await patch(north.token, first.id, { status: 'done' });
  await patch(asha.token, second.id, { status: 'in_progress' });

  // The brief: a synthetic PDF uploaded by the company (register the row, then upload the bytes).
  const brief = demoPdf(['Brand refresh brief (demo)', 'FICTIONAL brief for the hackathon demo.', 'Bakery: "Sunrise Bakes" (fictional)', 'Colours: warm brown and cream', 'Menu: 12 items, prices in rupees']);
  const path = `${project}/${randomUUID()}.pdf`;
  await rest(north.token, 'project_files', { project_id: project, uploader_id: north.id, storage_bucket: 'project-files', storage_path: path, original_name: 'Brand refresh brief (demo).pdf', mime_type: 'application/pdf', size_bytes: brief.length, task_id: null, milestone_id: null, version_label: 'v1' }, 'return=representation');
  await call('POST', `/storage/v1/object/project-files/${path}`, { token: north.token, raw: brief, type: 'application/pdf' });

  // Deliverable with history: v1 submitted, changes requested with feedback, v2 submitted and waiting for review (approve it live).
  await rest(north.token, 'deliverables', { project_id: project, title: 'Logo concepts (demo)', description: 'Three logo directions for the bakery.', acceptance_criteria: 'Readable at small sizes; works in one colour.', expected_format: 'PDF or a Figma link', due_date: inDays(5), milestone_id: ms?.id ?? null, task_id: first.id, created_by: north.id });
  const [deliverable] = await rpc(north.token, 'list_project_deliverables', { p_project: project });
  await rpc(asha.token, 'submit_deliverable', { p_deliverable_id: deliverable.id, p_kind: 'link', p_external_url: 'https://www.figma.com/file/demo-logo-concepts-v1', p_note: 'Three directions: classic, playful, minimal (demo).' });
  const v1 = (await rpc(north.token, 'list_project_deliverables', { p_project: project }))[0].versions.at(-1);
  await rpc(north.token, 'review_deliverable', { p_version_id: v1.id, p_decision: 'changes_requested', p_feedback: 'We like the playful direction. Please make the wordmark warmer and add a one-colour version (demo).' });
  await rpc(asha.token, 'submit_deliverable', { p_deliverable_id: deliverable.id, p_kind: 'link', p_external_url: 'https://www.figma.com/file/demo-logo-concepts-v2', p_note: 'Warmer wordmark and a one-colour version added (demo).' });

  const msg = (who, body) => rpc(who.token, 'send_project_message', { p_project: project, p_body: body, p_client_id: randomUUID() });
  await msg(north, 'Welcome aboard! The brief PDF is under Files (demo).');
  await msg(asha, 'Thanks! I have shared the first logo directions (demo).');

  console.log(JSON.stringify({ ok: true, password: pw, accounts: { freelancerA: base.freelancers.asha, freelancerB: base.freelancers.ravi, companyA: base.companies.a, companyB: base.companies.b }, jobs: J, project }, null, 2));
}

main().catch((e) => {
  console.error(`demo-seed failed: ${e.message}`);
  process.exit(1);
});
