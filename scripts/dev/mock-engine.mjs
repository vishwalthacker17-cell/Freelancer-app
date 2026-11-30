// Mock Supabase ENGINE: the in-memory implementation of the API the app uses (auth, PostgREST tables and RPCs, storage,
// Edge Functions), with fictional data only. Runtime-neutral (no Node-only APIs), so it runs in two hosts:
//   - scripts/dev/mock-supabase.mjs: the local HTTP server for development and tests (npm run mock);
//   - src/features/demo/demoBackend.ts: the in-browser Workola Demo Preview (EXPO_PUBLIC_WORKOLA_DEMO_MODE=true), where
//     requests never leave the browser tab.
// The original header follows.
// LOCAL UI TESTING ONLY. A small in-memory stand-in for the parts of Supabase the
// app uses (GoTrue auth, a few PostgREST tables with RLS-like rules, private CV
// storage, and the verify-pan Edge Function running the REAL core logic), so the
// sign-up / onboarding / PAN / CV flows can be exercised without a project or
// Docker. It is NOT Supabase: real behaviour must still be confirmed against a
// real (local or dev) project. Never point it at, or copy data from, a real one.
//
//   node scripts/dev/mock-supabase.mjs            # listens on http://127.0.0.1:54329
//   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329
//   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_LOCALMOCK
//
// Test controls (GET): /__admin/config?confirm=1|0, /__admin/complete?email= (company
// onboarding row), /__admin/role?email=&role=, /__admin/suspend?email=, /__admin/noprofile?email=,
// /__admin/expire?email=, /__admin/ttl?seconds=, /__admin/offline?on=1|0, /__admin/emails,
// /__admin/min-age?value=18 (omit value to unset), /__admin/pan?mode=unavailable|sandbox, /__admin/gst?mode=unavailable|sandbox&down=adapter|http|0&env=production|development,
// /__admin/dump (every stored table, for scanning), /__admin/urls (request lines only),
// /__admin/files, /__admin/state, /__admin/reset, /__admin/demo-base (fictional demo data; use `npm run demo:seed`),
// /__admin/dev-session?role=freelancer|company (DEV PREVIEW switcher: session for the seeded demo account of that role).

import { PAN_NOTICE_VERSION } from '../../supabase/functions/_shared/pan.ts';
import { handleVerifyPan, sandboxVerifier } from '../../supabase/functions/_shared/verify-pan-core.ts';
import { handleVerifyGst, sandboxGstVerifier } from '../../supabase/functions/_shared/verify-gst-core.ts';

// ---- runtime configuration (Node server or the in-browser demo; no Node-only APIs below this line) ----------------------
let BASE = 'http://127.0.0.1:54329';
let DEMO_PASSWORD = null; // set by the host: the local Node server, or a random per-session value in the browser demo
let uuidImpl = () => globalThis.crypto.randomUUID();
const randomUUID = () => uuidImpl();
/** Configure the engine. `uuid` lets the browser demo use deterministic ids (stable URLs across reloads). */
export function configureEngine({ base, demoPassword, uuid, ttl } = {}) {
  if (base) BASE = base;
  if (demoPassword) DEMO_PASSWORD = demoPassword;
  if (uuid) uuidImpl = uuid;
  reset();
  if (ttl) config.ttl = ttl;
}
export { PAN_NOTICE_VERSION };
// Portable byte/base64 helpers (work in Node 18+ and browsers).
const textOf = (bytes) => new TextDecoder().decode(bytes);
const b64urlEncode = (str) => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlDecode = (str) => { const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); };

let config, users, refresh, codes, verifyTokens, mails, offline, tables, files, urls, settings, panMode, gstMode, gstDown, logos, pfiles;
let storageFail = 0; // number of upcoming uploads to fail (test control)
let analyticsCalls = []; // accepted track_job_view calls (source + time only), for /__admin/analytics
function reset() {
  config = { confirm: false, ttl: 3600 };
  users = new Map(); refresh = new Map(); codes = new Map(); verifyTokens = new Map(); mails = []; offline = false;
  files = new Map(); urls = []; panMode = 'unavailable'; gstMode = 'unavailable'; gstDown = false; logos = new Map(); pfiles = new Map();
  settings = { environment: 'development', allow_demo_verification: true, min_freelancer_age: undefined };
  tables = { freelancer_profiles: [], freelancer_private: [], experience_entries: [], freelancer_skills: [], freelancer_interests: [],
    cv_versions: [], skills: [], freelancer_verifications: [], consent_records: [], audit_events: [],
    companies: [], company_private: [], company_verifications: [],
    portfolio_items: [], portfolio_item_skills: [], portfolio_media: [], freelancer_skill_sectors: [],
    jobs: [], saved_jobs: [], job_reports: [], user_preferences: [], job_skills: [], applications: [], application_snapshots: [], application_status_history: [], projects: [], employer_private_notes: [], project_tasks: [], project_milestones: [], project_files: [], deliverables: [], deliverable_versions: [], deliverable_reviews: [], deliverable_changes: [], project_messages: [], project_activity: [], notifications: [], reports: [], report_actions: [], job_recommendation_dismissals: [] };
  const industries = ['it', 'design', 'marketing', 'finance', 'construction', 'education', 'other'];
  tables.job_roles = industries.flatMap((slug, i) => ['Lead', 'Specialist', 'Assistant'].map((nm, k) => ({ id: (i + 1) * 10 + k, industry_id: i + 1, slug: slug + '_' + k, name: (slug === 'it' ? 'IT' : slug[0].toUpperCase() + slug.slice(1)) + ' ' + nm, active: true })));
  tables.industries = industries.map((slug, i) => ({ id: i + 1, slug, name: slug === 'it' ? 'IT' : slug[0].toUpperCase() + slug.slice(1), sort_order: i + 1, active: true }));
  const sk = [['JavaScript', 1], ['TypeScript', 1], ['React', 1], ['Figma', 2], ['UI design', 2], ['Content writing', 3], ['SEO', 3], ['Bookkeeping', 4], ['AutoCAD', 5], ['Teaching', 6], ['Communication', 7],
    // Prompt 4 demo marketplace skills
    ['Node.js', 1], ['Python', 1], ['SQL', 1], ['Flutter', 1], ['Power BI', 1], ['Data analysis', 1], ['Illustrator', 2], ['Video editing', 2], ['Motion graphics', 2], ['Google Ads', 3], ['Social media marketing', 3], ['Copywriting', 3], ['Tally', 4], ['GST filing', 4], ['Excel', 4], ['Site supervision', 5], ['Curriculum design', 6], ['Product management', 7], ['Operations', 7], ['Customer support', 7]];
  tables.skills = sk.map(([name, industry_id]) => ({ id: randomUUID(), name, industry_id, status: 'active', suggested_by: null }));
}
reset();

const b64 = (o) => b64urlEncode(JSON.stringify(o));
const jwt = (u, exp) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp })}.mock`;
const publicUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.confirmed ? '2026-01-01T00:00:00Z' : null,
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: u.meta, identities: [{ id: u.id, user_id: u.id, provider: 'email' }], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
function session(u) { const exp = Math.floor(Date.now() / 1000) + config.ttl; const rt = randomUUID(); refresh.set(rt, u.email); return { access_token: jwt(u, exp), token_type: 'bearer', expires_in: config.ttl, expires_at: exp, refresh_token: rt, user: publicUser(u) }; }
function send(res, status, body, headers = {}) { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(body === undefined ? '' : JSON.stringify(body)); }
const authErr = (res, status, code, msg) => send(res, status, { code: status, error_code: code, msg });
const pgErr = (res, status, code, message) => send(res, status, { code, message, details: null, hint: null });
// The host reads the whole body first and passes it as `req.body` (Uint8Array / Buffer).
const readRaw = async (req) => req.body ?? new Uint8Array(0);
const readBody = async (req) => { const raw = textOf(await readRaw(req)); try { return raw ? JSON.parse(raw) : {}; } catch { return {}; } };
function userFromBearer(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  if (!m) return null;
  try { const p = JSON.parse(b64urlDecode(m[1].split('.')[1])); return [...users.values()].find((u) => u.id === p.sub) ?? null; } catch { return null; }
}
const redirectWithCode = (res, redirect, email) => { const code = randomUUID(); codes.set(code, email); res.writeHead(302, { location: `${redirect}${redirect.includes('?') ? '&' : '?'}code=${code}` }); res.end(); };

// ---- verify-pan: the REAL core with an in-memory store ------------------------------------------------
function panStore() {
  return {
    async recordConsent(uid, version, provider) { const id = randomUUID(); tables.consent_records.push({ id, user_id: uid, purpose: 'pan_verification', notice_version: version, provider }); return id; },
    async getState(uid) { return tables.freelancer_verifications.find((v) => v.freelancer_id === uid)?.state ?? null; },
    async upsertVerification(uid, f) { const row = tables.freelancer_verifications.find((v) => v.freelancer_id === uid); if (row) Object.assign(row, f, { updated_at: new Date().toISOString() }); },
    async countRecentAttempts(uid, since) { return tables.audit_events.filter((a) => a.actor_id === uid && a.action === 'pan_verification' && a.created_at >= since).length; },
    async audit(uid, action, meta) { tables.audit_events.push({ id: randomUUID(), actor_id: uid, action, meta, created_at: new Date().toISOString() }); },
  };
}
async function runVerifyPan(u, body) {
  const request = body?.action === 'verify' ? { action: 'verify', pan: String(body.pan ?? ''), consentVersion: String(body.consentVersion ?? '') } : { action: body?.action === 'defer' ? 'defer' : 'status' };
  return handleVerifyPan(u.id, request, {
    configuredMode: panMode === 'sandbox' ? 'sandbox' : 'unavailable',
    verifier: panMode === 'sandbox' ? sandboxVerifier : null,
    settings: { environment: settings.environment, allowDemoVerification: settings.allow_demo_verification },
    store: panStore(), now: () => new Date(), log: () => {},
  });
}

// ---- company model: mirrors migration 13 (my_company / save_company_details / invalidation / gate) ------------------------
const blankVerification = (company_id) => ({ company_id, kind: 'gst', state: 'not_started', provider: null, provider_reference: null, is_demo: false, consent_id: null, result_meta: null, failure_code: null, format_checked_at: null, submitted_at: null, verified_at: null });
const companyOf = (u) => tables.companies.find((c) => c.owner_id === u.id);
function resetVerification(companyId) {
  const v = tables.company_verifications.find((x) => x.company_id === companyId);
  if (v && ['format_checked', 'pending', 'verified', 'failed', 'needs_support', 'demo_verified'].includes(v.state)) Object.assign(v, blankVerification(companyId));
}
// company_can_publish: real verification always; demo only outside production while demo verification is enabled
function canPublish(companyId) {
  const v = tables.company_verifications.find((x) => x.company_id === companyId);
  if (!v) return false;
  if (v.state === 'verified' && !v.is_demo) return true;
  return v.state === 'demo_verified' && v.is_demo && settings.environment !== 'production' && settings.allow_demo_verification === true;
}
function myCompany(u) {
  const c = u.db.role === 'company' ? companyOf(u) : null; if (!c) return null;
  const p = tables.company_private.find((x) => x.company_id === c.id) ?? {}; const v = tables.company_verifications.find((x) => x.company_id === c.id) ?? blankVerification(c.id);
  const { owner_id, ...pub } = c;
  return { ...pub, industry_id: c.industry_id ?? null, gstin: p.gstin ?? null, phone: p.phone ?? null, contact_email: p.contact_email ?? null, address_line: p.address_line ?? null,
    verification: { state: v.state, provider: v.provider, is_demo: v.is_demo, failure_code: v.failure_code, format_checked_at: v.format_checked_at, submitted_at: v.submitted_at, verified_at: v.verified_at }, can_publish: canPublish(c.id) };
}
function saveCompanyDetails(u, b) {
  if (u.db.role !== 'company') return ['42501', 'only_companies_can_register'];
  const name = String(b.p_name ?? '').trim(), gstin = String(b.p_gstin ?? '').trim().toUpperCase();
  if (name.length < 2 || name.length > 120 || !String(b.p_description ?? '').trim() || !String(b.p_business_city ?? '').trim()) return ['23514', 'check constraint "companies"'];
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin) || !/^\+[1-9][0-9]{7,14}$/.test(b.p_phone ?? '') || !String(b.p_contact_email ?? '').includes('@') || String(b.p_address_line ?? '').trim().length < 3) return ['23514', 'check constraint "company_private"'];
  let c = companyOf(u); const old = c && tables.company_private.find((x) => x.company_id === c.id);
  const v = c && tables.company_verifications.find((x) => x.company_id === c.id);
  if (c && v?.state === 'pending' && (gstin !== old?.gstin || name !== c.name)) return ['55006', 'verification_in_progress'];
  if (tables.company_private.some((x) => x.gstin === gstin && x.company_id !== c?.id)) return ['23505', 'gstin_already_registered'];
  if (!c) { c = { id: randomUUID(), owner_id: u.id, name, description: b.p_description.trim(), business_city: b.p_business_city.trim(), industry_id: null, website: null, size_band: null, logo_path: null, social_links: [] }; tables.companies.push(c); tables.company_verifications.push(blankVerification(c.id)); }
  else { const renamed = c.name !== name; Object.assign(c, { name, description: b.p_description.trim(), business_city: b.p_business_city.trim() }); if (renamed) resetVerification(c.id); }
  let p = tables.company_private.find((x) => x.company_id === c.id);
  const gstinChanged = p && p.gstin !== gstin;
  if (!p) { p = { company_id: c.id }; tables.company_private.push(p); }
  Object.assign(p, { gstin, phone: b.p_phone, contact_email: String(b.p_contact_email).trim(), address_line: String(b.p_address_line).trim() });
  if (gstinChanged) resetVerification(c.id);
  return [null, c.id];
}
// ---- verify-gst: the REAL core with an in-memory store ------------------------------------------------------------------
function gstStore() {
  return {
    async getCompany(uid) { const c = tables.companies.find((x) => x.owner_id === uid); if (!c) return null; const p = tables.company_private.find((x) => x.company_id === c.id); const v = tables.company_verifications.find((x) => x.company_id === c.id);
      return { companyId: c.id, name: c.name, gstin: p?.gstin ?? null, state: v?.state ?? 'not_started' }; },
    async recordConsent(uid, version, provider) { const id = randomUUID(); tables.consent_records.push({ id, user_id: uid, purpose: 'gst_verification', notice_version: version, provider }); return id; },
    async upsertVerification(cid, f) { const v = tables.company_verifications.find((x) => x.company_id === cid); Object.assign(v, f); },
    async countRecentAttempts(uid, since) { return tables.audit_events.filter((a) => a.actor_id === uid && a.action === 'gst_verification' && a.created_at >= since).length; },
    async audit(uid, action, meta) { tables.audit_events.push({ id: randomUUID(), actor_id: uid, action, meta, created_at: new Date().toISOString() }); },
  };
}
const flakyVerifier = { name: 'demo-sandbox', verify: (g) => (gstDown === 'adapter' ? Promise.reject(new Error('provider down')) : sandboxGstVerifier.verify(g)) };
async function runVerifyGst(u, body) {
  const request = body?.action === 'verify' ? { action: 'verify', consentVersion: String(body.consentVersion ?? '') } : { action: body?.action === 'defer' ? 'defer' : 'status' };
  return handleVerifyGst(u.id, request, {
    configuredMode: gstMode === 'sandbox' ? 'sandbox' : 'unavailable',
    verifier: gstMode === 'sandbox' ? flakyVerifier : null,
    settings: { environment: settings.environment, allowDemoVerification: settings.allow_demo_verification },
    store: gstStore(), now: () => new Date(), log: () => {},
  });
}

// ---- applications: jobs, apply/open/status/hire and the employer detail/list (mirrors migrations 07 and 15) --------------------
const userById = (id) => [...users.values()].find((x) => x.id === id);
const ownsJob = (u, job) => !!job && tables.companies.some((c) => c.id === job.company_id && c.owner_id === u.id);
function buildSnapshot(fid) {
  const fp = tables.freelancer_profiles.find((f) => f.freelancer_id === fid); const pr = tables.freelancer_private.find((f) => f.freelancer_id === fid);
  const ind = (i) => tables.industries.find((x) => x.id === i)?.name;
  return {
    display_name: userById(fid)?.meta.display_name ?? 'User', headline: fp.headline ?? null, summary: fp.summary ?? null, city: fp.city, employment_status: fp.employment_status,
    experience_summary: fp.experience_summary ?? null, availability_note: fp.availability_note ?? null,
    skills: tables.freelancer_skills.filter((r) => r.freelancer_id === fid).map((r) => ({ r, s: tables.skills.find((x) => x.id === r.skill_id) })).map(({ r, s }) => ({ skill_id: s.id, name: s.name, status: s.status, level: r.level ?? null, years: r.years ?? null, sectors: tables.freelancer_skill_sectors.filter((x) => x.freelancer_id === fid && x.skill_id === r.skill_id).map((x) => ind(x.industry_id)).sort() })),
    experience: tables.experience_entries.filter((e) => e.freelancer_id === fid && !e.archived_at && e.visibility !== 'private').map((e) => ({ title: e.title, organisation_label: e.organisation_label ?? null, start_date: e.start_date, end_date: e.end_date ?? null, is_current: e.is_current, description: e.description ?? null, responsibilities: e.responsibilities ?? null, outcomes: e.outcomes ?? null })),
    portfolio: tables.portfolio_items.filter((i) => i.freelancer_id === fid && !i.archived_at && i.visibility !== 'private').map((i) => ({ item_id: i.id, title: i.title, summary: i.summary, contribution_role: i.contribution_role, problem_brief: i.problem_brief, deliverables_text: i.deliverables_text, tools: i.tools, outcome: i.outcome_confirmed ? i.outcome : null, public_url: i.public_url, is_redacted: i.is_redacted, period_start: i.period_start, period_end: i.period_end, skills: tables.portfolio_item_skills.filter((x) => x.item_id === i.id).map((x) => tables.skills.find((s) => s.id === x.skill_id)?.name).filter(Boolean).sort(), media_ids: tables.portfolio_media.filter((m) => m.item_id === i.id).map((m) => m.id) })),
    contact: { phone: pr.phone },
  };
}
const logStatus = (appId, from, to, actor, reason) => tables.application_status_history.push({ application_id: appId, from_status: from, to_status: to, actor_id: actor, reason: reason || null, created_at: new Date().toISOString() });
const notFound = (res) => pgErr(res, 404, 'P0002', 'not_found');
function companyCanReadCv(u, path) { const cv = tables.cv_versions.find((c) => c.storage_path === path); return !!cv && tables.applications.some((a) => a.cv_version_id === cv.id && ownsJob(u, tables.jobs.find((j) => j.id === a.job_id))); }
function companyCanReadMedia(u, path) {
  const m = tables.portfolio_media.find((x) => x.storage_path === path); if (!m) return false;
  return tables.applications.some((a) => ownsJob(u, tables.jobs.find((j) => j.id === a.job_id)) && (tables.application_snapshots.find((s) => s.application_id === a.id)?.snapshot.portfolio ?? []).some((p) => p.media_ids.includes(m.id)));
}
function applicantDetail(u, id) {
  const a = tables.applications.find((x) => x.id === id); const job = a && tables.jobs.find((j) => j.id === a.job_id);
  if (u.db.role !== 'company' || !a || !ownsJob(u, job)) return null;
  const snap = tables.application_snapshots.find((s) => s.application_id === a.id)?.snapshot ?? {}; const cv = tables.cv_versions.find((c) => c.id === a.cv_version_id);
  const skillRow = (id2) => tables.skills.find((s) => s.id === id2); const cat = (s) => tables.industries.find((i) => i.id === s?.industry_id)?.name ?? null;
  return {
    application: { id: a.id, status: a.status, note: a.note, applied_at: a.created_at, viewed_at: a.viewed_at ?? null, decided_at: a.decided_at ?? null, project_id: tables.projects.find((p) => p.application_id === a.id)?.id ?? null },
    actions: { can_shortlist: a.status === 'viewed', can_reject: ['applied', 'viewed', 'shortlisted'].includes(a.status), can_hire: ['applied', 'viewed', 'shortlisted'].includes(a.status) && job.state === 'open' && job.hires_count < job.openings },
    job: { id: job.id, title: job.title, state: job.state, city: job.city ?? null, is_remote: !!job.is_remote, openings: job.openings, hires_count: job.hires_count, skills: tables.job_skills.filter((j) => j.job_id === job.id).map((j) => ({ skill_id: j.skill_id, name: skillRow(j.skill_id).name, requirement: j.requirement, category: cat(skillRow(j.skill_id)) })).sort((x, y) => (x.requirement === y.requirement ? x.name.localeCompare(y.name) : x.requirement < y.requirement ? -1 : 1)) },
    candidate: {
      display_name: snap.display_name, headline: snap.headline, summary: snap.summary, city: snap.city, employment_status: snap.employment_status, experience_summary: snap.experience_summary, availability_note: snap.availability_note,
      skills: (snap.skills ?? []).map((s) => ({ ...s, category: cat(skillRow(s.skill_id)) })),
      experience: [...(snap.experience ?? [])].sort((x, y) => (y.is_current ? 1 : 0) - (x.is_current ? 1 : 0) || String(y.start_date).localeCompare(String(x.start_date))),
      portfolio: (snap.portfolio ?? []).map((p) => ({ id: p.item_id, ...p, media: tables.portfolio_media.filter((m) => (p.media_ids ?? []).includes(m.id)).map((m) => ({ id: m.id, kind: m.kind, mime_type: m.mime_type, ref: companyCanReadMedia(u, m.storage_path) ? m.storage_path : null })) })),
      contact: { phone: snap.contact?.phone ?? null },
    },
    cv: { id: cv.id, original_name: cv.original_name ?? null, mime_type: cv.mime_type, size_bytes: cv.size_bytes, uploaded_at: cv.created_at, ref: cv.storage_path },
    history: tables.application_status_history.filter((h) => h.application_id === a.id).map((h) => ({ from: h.from_status, to: h.to_status, reason: h.reason, at: h.created_at })),
  };
}
async function applicationsRpc(req, res, name, u) {
  const b = await readBody(req);
  if (name === 'get_applicant_detail') { const d = applicantDetail(u, b.p_application_id); return d ? send(res, 200, d) : notFound(res); }
  if (name === 'list_job_applicants') {
    const job = tables.jobs.find((j) => j.id === b.p_job_id); if (u.db.role !== 'company' || !ownsJob(u, job)) return notFound(res);
    const apps = tables.applications.filter((a) => a.job_id === job.id && (!b.p_status || a.status === b.p_status)).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
    const limit = Math.min(Math.max(b.p_limit ?? 25, 1), 100), off = Math.max(b.p_offset ?? 0, 0);
    const forJob = tables.applications.filter((a) => a.job_id === job.id); const cnt = (st) => forJob.filter((a) => a.status === st).length; const wanted = new Set(tables.job_skills.filter((j) => j.job_id === job.id).map((j) => j.skill_id));
    return send(res, 200, { job: { id: job.id, title: job.title, state: job.state, deadline_at: job.deadline_at ?? null, openings: job.openings, hires_count: job.hires_count }, total: apps.length, has_more: off + limit < apps.length,
      status_counts: { all: forJob.length, applied: cnt('applied'), viewed: cnt('viewed'), shortlisted: cnt('shortlisted'), rejected: cnt('rejected'), hired: cnt('hired') },
      items: apps.slice(off, off + limit).map((a) => {
        const s = tables.application_snapshots.find((x) => x.application_id === a.id)?.snapshot ?? {}; const exp = [...(s.experience ?? [])].sort((x, y) => (y.is_current ? 1 : 0) - (x.is_current ? 1 : 0) || String(y.start_date).localeCompare(String(x.start_date)));
        return { application_id: a.id, status: a.status, applied_at: a.created_at, display_name: s.display_name, headline: s.headline, city: s.city, experience_summary: (s.experience_summary ?? '').trim() || null, experience_count: exp.length, latest_role: exp[0]?.title ?? null, portfolio_count: (s.portfolio ?? []).length, relevant_skills: (s.skills ?? []).filter((k) => wanted.has(k.skill_id)).map((k) => k.name).sort(), skill_count: (s.skills ?? []).length };
      }) });
  }
  if (name === 'get_application_project') { const ap = tables.applications.find((x) => x.id === b.p_application_id); if (u.db.role !== 'company' || !ap || !ownsJob(u, tables.jobs.find((j) => j.id === ap.job_id))) return notFound(res); const p = tables.projects.find((x) => x.application_id === ap.id); return send(res, 200, p ? { id: p.id, state: p.state } : null); }
  if (name === 'set_project_state') {
    const p = tables.projects.find((x) => x.id === b.p_project_id); const ap = p && tables.applications.find((x) => x.id === p.application_id);
    if (u.db.role !== 'company' || !ap || !ownsJob(u, tables.jobs.find((j) => j.id === ap.job_id))) return notFound(res);
    if (!(p.state === 'setup' && ['active', 'cancelled'].includes(b.p_to))) return pgErr(res, 400, '23514', `invalid project transition ${p.state} -> ${b.p_to}`);
    p.state = b.p_to; return send(res, 204);
  }
  if (name === 'apply_to_job') {
    if (u.db.role !== 'freelancer') return pgErr(res, 403, '42501', 'only_freelancers_can_apply');
    const job = tables.jobs.find((j) => j.id === b.p_job_id); if (!job) return pgErr(res, 404, 'P0002', 'job_not_found'); if (job.state !== 'open' || (job.deadline_at && new Date(job.deadline_at) <= new Date())) return pgErr(res, 400, '23514', 'job_not_open');
    if (!panSatisfied(u.id)) return pgErr(res, 403, '42501', 'verification_required');
    const cvId = tables.freelancer_private.find((f) => f.freelancer_id === u.id)?.current_cv_version_id; if (!cvId) return pgErr(res, 400, '23514', 'cv_required');
    if (tables.applications.some((a) => a.job_id === job.id && a.freelancer_id === u.id)) return pgErr(res, 409, '23505', 'already_applied');
    const a = { id: randomUUID(), job_id: job.id, freelancer_id: u.id, status: 'applied', note: (b.p_note ?? '').trim() || null, cv_version_id: cvId, viewed_at: null, decided_at: null, created_at: new Date(Date.now() + tables.applications.length).toISOString() };
    tables.applications.push(a); tables.application_snapshots.push({ application_id: a.id, schema_version: 2, snapshot: buildSnapshot(u.id) }); logStatus(a.id, null, 'applied', u.id); mockNotify(tables.companies.find((c) => c.id === job.company_id)?.owner_id, 'new_application', 'New application', `A freelancer applied to "${job.title}"`, `/company/jobs/${job.id}/applicants/${a.id}`, 'application', a.id, `new_application:${a.id}`); return send(res, 200, a.id);
  }
  const a = tables.applications.find((x) => x.id === b.p_application_id); const job = a && tables.jobs.find((j) => j.id === a.job_id);
  if (u.db.role !== 'company' || !a || !ownsJob(u, job)) return notFound(res);
  if (name === 'open_application') { if (a.status === 'applied') { a.status = 'viewed'; a.viewed_at = new Date().toISOString(); logStatus(a.id, 'applied', 'viewed', u.id); mockNotify(a.freelancer_id, 'application_status_changed', 'Application viewed', `The company viewed your application for "${job.title}"`, `/freelancer/offers/${a.id}`, 'application', a.id, `app_status:${a.id}:viewed`); } return send(res, 200, a.status); }
  if (name === 'update_application_status') {
    const to = b.p_to; if (!['shortlisted', 'rejected'].includes(to)) return pgErr(res, 400, '22023', 'use_dedicated_function');
    const ok = (a.status === 'viewed' && to === 'shortlisted') || (['applied', 'viewed', 'shortlisted'].includes(a.status) && to === 'rejected');
    if (!ok) return pgErr(res, 400, '23514', `invalid application transition ${a.status} -> ${to}`);
    logStatus(a.id, a.status, to, u.id, b.p_reason); a.status = to; mockNotify(a.freelancer_id, 'application_status_changed', `Application ${to}`, `Your application for "${job.title}" is now ${to}`, `/freelancer/offers/${a.id}`, 'application', a.id, `app_status:${a.id}:${to}`); if (to === 'rejected') a.decided_at = new Date().toISOString(); return send(res, 200, to);
  }
  if (name === 'hire_applicant') {
    const existing = tables.projects.find((p) => p.application_id === a.id); if (existing) return send(res, 200, existing.id);
    if (!['applied', 'viewed', 'shortlisted'].includes(a.status)) return pgErr(res, 400, '23514', 'invalid_state');
    if (job.state !== 'open') return pgErr(res, 400, '23514', 'job_not_open'); if (job.hires_count >= job.openings) return pgErr(res, 400, '23514', 'no_openings');
    logStatus(a.id, a.status, 'hired', u.id, 'Hired'); a.status = 'hired'; a.decided_at = new Date().toISOString(); job.hires_count += 1; if (job.hires_count >= job.openings) job.state = 'filled';
    const co = tables.companies.find((c) => c.id === job.company_id); const p = { id: randomUUID(), application_id: a.id, job_id: job.id, company_id: job.company_id, freelancer_id: a.freelancer_id, title: job.title, state: 'setup', start_date: job.start_date ?? null, due_date: null, created_at: new Date().toISOString(), scope_snapshot: { description: job.description, deliverables: job.deliverables, acceptance_criteria: job.acceptance_criteria ?? null, pay_type: job.pay_type, pay_structure: job.pay_structure, pay_min_paise: job.pay_min_paise, pay_max_paise: job.pay_max_paise ?? null, deadline_at: job.deadline_at, start_date: job.start_date ?? null, duration_text: job.duration_text ?? null, job_id: job.id, company_id: job.company_id, freelancer_id: a.freelancer_id, company_name: co?.name, freelancer_name: userById(a.freelancer_id)?.meta.display_name } }; tables.projects.push(p); wrLog(p, u.id, 'project_created', 'Project created from hired application'); mockNotify(a.freelancer_id, 'application_status_changed', 'You were hired', `You were hired for "${job.title}"`, `/projects/${p.id}`, 'project', p.id, `app_status:${a.id}:hired`); return send(res, 200, p.id);
  }
  return pgErr(res, 404, 'PGRST202', 'function not found');
}

// ---- job management (mirrors migration 16) ------------------------------------------------------------------------------------
const J_ENUMS = { experience_level: ['fresher', 'years_1_3', 'years_3_plus'], job_type: ['full_time', 'part_time', 'one_time_project'], pay_type: ['per_project', 'per_hour', 'per_month'], pay_structure: ['fixed', 'range'] };
const hasApps = (jobId) => tables.applications.some((a) => a.job_id === jobId);
const jobCompany = (u) => (u.db.role === 'company' ? tables.companies.find((c) => c.owner_id === u.id) : null);
function jobIssues(j) {
  const r = []; const add = (field, message) => r.push({ field, message });
  if (!j.title || j.title.trim().length < 5) add('title', 'Give the job a title of at least 5 characters.');
  if (!j.description || j.description.length < 50) add('description', 'Describe the work in at least 50 characters.');
  if (!j.deliverables || j.deliverables.trim().length < 10) add('deliverables', 'Say what will be delivered (at least 10 characters).');
  if (j.industry_id == null) add('industry_id', 'Choose an industry.'); if (j.role_id == null) add('role_id', 'Choose a role in that industry.');
  if (!tables.job_skills.some((s) => s.job_id === j.id && s.requirement === 'required')) add('skills', 'Choose at least one required skill from the list.');
  if (!j.experience_level) add('experience_level', 'Choose an experience level.'); if (!j.job_type) add('job_type', 'Choose a job type.'); if (!j.pay_type) add('pay_type', 'Choose how the pay is counted (per project, hour or month).');
  if (!j.pay_structure || !(j.pay_min_paise > 0)) add('pay', 'Enter a pay amount greater than zero.'); else if (j.pay_structure === 'range' && !(j.pay_max_paise >= j.pay_min_paise)) add('pay', 'The highest pay must not be lower than the lowest pay.');
  if (j.is_remote && j.city) add('location', 'A remote job should not also name a city. Choose one.'); else if (!j.is_remote && !j.city) add('location', 'Enter a city, or mark the job as remote.');
  if (!j.deadline_at) add('deadline_at', 'Set the last date to apply.'); else if (new Date(j.deadline_at) <= new Date()) add('deadline_at', 'The application deadline must be in the future.');
  return r;
}
const jobFull = (j) => ({ id: j.id, state: j.state, title: j.title, description: j.description ?? null, deliverables: j.deliverables ?? null, acceptance_criteria: j.acceptance_criteria ?? null, industry_id: j.industry_id ?? null, role_id: j.role_id ?? null, experience_level: j.experience_level ?? null, job_type: j.job_type ?? null, pay_type: j.pay_type ?? null, pay_structure: j.pay_structure ?? null, pay_min_paise: j.pay_min_paise ?? null, pay_max_paise: j.pay_max_paise ?? null, city: j.city ?? null, is_remote: !!j.is_remote, deadline_at: j.deadline_at ?? null, start_date: j.start_date ?? null, duration_text: j.duration_text ?? null, working_hours_text: j.working_hours_text ?? null, tools: j.tools ?? [], revision_policy: j.revision_policy ?? null, openings: j.openings ?? 1, hires_count: j.hires_count ?? 0, published_at: j.published_at ?? null, closed_at: j.closed_at ?? null, filled_at: j.filled_at ?? null, created_at: j.created_at ?? new Date().toISOString() });
function ownedJob(u, id) { const j = tables.jobs.find((x) => x.id === id); const c = jobCompany(u); return j && c && j.company_id === c.id ? j : null; }
function jobsRpc(name, b, u, res) {
  const nf = () => pgErr(res, 404, 'P0002', 'not_found'); const bad = (code, msg, st = 400) => pgErr(res, st, code, msg);
  if (u.db.role !== 'company') return name === 'save_job_draft' ? bad('42501', 'only_companies_can_post', 403) : nf();
  const c = jobCompany(u);
  if (name === 'list_my_jobs') {
    if (!c) return send(res, 200, { items: [], total: 0, has_more: false, counts: { draft: 0, open: 0, closed: 0, filled: 0 } });
    const all = tables.jobs.filter((j) => j.company_id === c.id && !j.archived_at); const sel = all.filter((j) => !b.p_state || j.state === b.p_state).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
    const limit = Math.min(Math.max(b.p_limit ?? 25, 1), 100), off = Math.max(b.p_offset ?? 0, 0);
    const cnt = (s) => all.filter((j) => j.state === s).length;
    return send(res, 200, { total: sel.length, has_more: off + limit < sel.length, counts: { draft: cnt('draft'), open: cnt('open'), closed: cnt('closed'), filled: cnt('filled') }, items: sel.slice(off, off + limit).map((j) => ({ id: j.id, title: j.title, state: j.state, deadline_at: j.deadline_at ?? null, published_at: j.published_at ?? null, created_at: j.created_at, city: j.city ?? null, is_remote: !!j.is_remote, pay_type: j.pay_type ?? null, pay_structure: j.pay_structure ?? null, pay_min_paise: j.pay_min_paise ?? null, pay_max_paise: j.pay_max_paise ?? null, openings: j.openings ?? 1, hires_count: j.hires_count ?? 0, application_count: tables.applications.filter((a) => a.job_id === j.id).length, new_count: tables.applications.filter((a) => a.job_id === j.id && a.status === 'applied').length, accepting_applications: j.state === 'open' && new Date(j.deadline_at) > new Date() })) });
  }
  if (name === 'get_my_job') {
    const j = ownedJob(u, b.p_job_id); if (!j) return nf();
    return send(res, 200, { job: jobFull(j), company_name: c.name, skills: tables.job_skills.filter((s) => s.job_id === j.id).map((s) => { const sk = tables.skills.find((x) => x.id === s.skill_id); return { skill_id: sk.id, name: sk.name, requirement: s.requirement, category: tables.industries.find((i) => i.id === sk.industry_id)?.name ?? null }; }),
      application_count: tables.applications.filter((a) => a.job_id === j.id).length, terms_locked: hasApps(j.id), accepting_applications: j.state === 'open' && new Date(j.deadline_at) > new Date(), can_publish: canPublish(c.id), issues: j.state === 'draft' ? jobIssues(j) : [],
      revisions: (j.revisions ?? []).map((r) => ({ revision_no: r.revision_no, reason: r.reason, changes: r.changes, at: r.at })) });
  }
  if (name === 'publish_job') {
    const j = ownedJob(u, b.p_job_id); if (!j) return nf(); if (j.state !== 'draft') return bad('23514', 'invalid_state');
    if (!tables.job_skills.some((s) => s.job_id === j.id && s.requirement === 'required')) return bad('23514', 'required_skill_missing');
    if (!canPublish(c.id)) return bad('42501', 'company_not_verified', 403); if (jobIssues(j).length) return bad('23514', 'job_incomplete');
    j.state = 'open'; j.published_at = new Date().toISOString(); return send(res, 204);
  }
  if (name === 'close_job') { const j = ownedJob(u, b.p_job_id); if (!j) return nf(); if (j.state !== 'open') return bad('23514', 'invalid_state'); j.state = 'closed'; j.closed_at = new Date().toISOString(); return send(res, 204); }
  if (name === 'revise_job_scope') {
    const j = ownedJob(u, b.p_job_id); if (!j) return nf(); if (j.state !== 'open') return bad('23514', 'invalid_state');
    if (!b.p_reason || b.p_reason.trim().length < 5) return bad('22023', 'reason_required');
    const ch = b.p_changes ?? {}; const allowed = ['deliverables', 'acceptance_criteria', 'duration_text', 'start_date', 'working_hours_text', 'tools', 'revision_policy', 'deadline_at'];
    if (Object.keys(ch).some((k) => !allowed.includes(k))) return bad('22023', 'field_not_revisable');
    const diff = {};
    for (const k of Object.keys(ch)) {
      let nv = ch[k]; if (typeof nv === 'string') nv = nv.trim() || null;
      if (k === 'deliverables' && (!nv || nv.length < 10)) return bad('23514', 'job_incomplete');
      if (k === 'deadline_at') { if (new Date(nv) < new Date(j.deadline_at)) return bad('23514', 'deadline_cannot_be_shortened'); if (new Date(nv) <= new Date()) return bad('23514', 'deadline_must_be_in_the_future'); if (new Date(nv).getTime() === new Date(j.deadline_at).getTime()) continue; }
      const ov = j[k] ?? null; if (JSON.stringify(ov) !== JSON.stringify(nv)) diff[k] = { from: ov, to: nv };
    }
    if (!Object.keys(diff).length) return bad('22023', 'no_changes');
    for (const [k, v] of Object.entries(diff)) j[k] = v.to; j.revisions ??= []; const no = j.revisions.length + 1; j.revisions.push({ revision_no: no, reason: b.p_reason.trim(), changes: diff, at: new Date().toISOString() }); return send(res, 200, no);
  }
  // save_job_draft
  const d = b.p_data; if (!d || typeof d !== 'object' || Array.isArray(d)) return bad('22023', 'invalid_items'); if (!c) return bad('42501', 'only_companies_can_post', 403);
  const req = b.p_required ?? null, pref = b.p_preferred ?? null;
  if (req && pref && req.some((x) => pref.includes(x))) return bad('22023', 'skill_conflict');
  for (const sid of [...(req ?? []), ...(pref ?? [])]) if (tables.skills.find((s) => s.id === sid)?.status !== 'active') return bad('23514', 'only active skills can be attached to a job');
  let j;
  if (!b.p_job_id) {
    if (b.p_client_request_id) { const ex = tables.jobs.find((x) => x.company_id === c.id && x.client_request_id === b.p_client_request_id); if (ex) return send(res, 200, ex.id); }
    if (!d.title || !String(d.title).trim()) return bad('23514', 'title_required');
    j = { id: randomUUID(), company_id: c.id, title: String(d.title).trim(), state: 'draft', openings: 1, hires_count: 0, is_remote: false, tools: [], client_request_id: b.p_client_request_id ?? null, created_at: new Date(Date.now() + tables.jobs.length).toISOString() }; tables.jobs.push(j);
  } else { j = ownedJob(u, b.p_job_id); if (!j) return nf(); if (!['draft', 'open'].includes(j.state)) return bad('23514', 'invalid_state'); }
  const next = { ...j }; const has = (k) => Object.prototype.hasOwnProperty.call(d, k); const txt = (k) => (typeof d[k] === 'string' ? d[k].trim() || null : d[k] ?? null);
  for (const k of ['title', 'description', 'deliverables', 'acceptance_criteria', 'duration_text', 'working_hours_text', 'revision_policy']) if (has(k)) next[k] = txt(k);
  for (const k of Object.keys(J_ENUMS)) if (has(k)) { if (d[k] !== null && !J_ENUMS[k].includes(d[k])) return bad('22P02', `invalid input value for enum ${k}`); next[k] = d[k]; }
  for (const k of ['industry_id', 'role_id', 'pay_min_paise', 'pay_max_paise', 'openings']) if (has(k)) next[k] = d[k] === null ? null : Number(d[k]);
  if (has('deadline_at')) next.deadline_at = d.deadline_at; if (has('start_date')) next.start_date = d.start_date; if (has('tools')) next.tools = d.tools ?? [];
  next.is_remote = has('is_remote') ? !!d.is_remote : !!j.is_remote; next.city = has('city') ? txt('city') : j.city ?? null;
  if (next.is_remote && next.city) return bad('23514', 'remote_city_conflict');
  if (next.title && (next.title.length < 5 || next.title.length > 120)) return bad('23514', 'check constraint jobs_title_check');
  if (next.pay_min_paise != null && !(next.pay_min_paise > 0)) return bad('23514', 'check constraint jobs_pay_min_paise_check');
  if (next.pay_structure === 'fixed' && next.pay_max_paise != null) return bad('23514', 'check constraint jobs_pay_structure_shape');
  if (next.pay_structure === 'range' && !(next.pay_max_paise != null && next.pay_max_paise >= next.pay_min_paise)) return bad('23514', 'check constraint jobs_pay_structure_shape');
  if (next.role_id != null && next.industry_id != null && !tables.job_roles.some((r) => r.id === next.role_id && r.industry_id === next.industry_id)) return bad('23503', 'foreign key violation job_roles');
  if (hasApps(j.id)) {
    const core = ['title', 'description', 'pay_type', 'pay_structure', 'pay_min_paise', 'pay_max_paise', 'industry_id', 'role_id', 'job_type', 'experience_level', 'city', 'is_remote'];
    if (core.some((k) => (next[k] ?? null) !== (j[k] ?? null))) return bad('42501', 'job terms are locked once applications exist', 403);
    const scope = ['deliverables', 'acceptance_criteria', 'duration_text', 'start_date', 'working_hours_text', 'revision_policy', 'deadline_at'];
    if (scope.some((k) => (next[k] ?? null) !== (j[k] ?? null)) || JSON.stringify(next.tools ?? []) !== JSON.stringify(j.tools ?? [])) return bad('42501', 'job scope changes must be recorded as a revision', 403);
  }
  if (req || pref) {
    const cur = tables.job_skills.filter((s) => s.job_id === j.id); const curReq = cur.filter((s) => s.requirement === 'required').map((s) => s.skill_id).sort().join(), curPref = cur.filter((s) => s.requirement === 'preferred').map((s) => s.skill_id).sort().join();
    if (hasApps(j.id) && ((req && [...req].sort().join() !== curReq) || (pref && [...pref].sort().join() !== curPref))) return bad('42501', 'job terms are locked once applications exist', 403);
    if (req) { tables.job_skills = tables.job_skills.filter((s) => !(s.job_id === j.id && s.requirement === 'required')); for (const sid of req) { tables.job_skills = tables.job_skills.filter((s) => !(s.job_id === j.id && s.skill_id === sid)); tables.job_skills.push({ job_id: j.id, skill_id: sid, requirement: 'required' }); } }
    if (pref) { tables.job_skills = tables.job_skills.filter((s) => !(s.job_id === j.id && s.requirement === 'preferred')); for (const sid of pref) { tables.job_skills = tables.job_skills.filter((s) => !(s.job_id === j.id && s.skill_id === sid)); tables.job_skills.push({ job_id: j.id, skill_id: sid, requirement: 'preferred' }); } }
  }
  Object.assign(j, next); return send(res, 200, j.id);
}

// ---- job discovery (mirrors migration 17) ----------------------------------------------------------------------------------------
const esc = (x) => String(x).toLowerCase();
function badgeOf(companyId) {
  const v = tables.company_verifications.find((x) => x.company_id === companyId);
  if (!v) return 'not_verified'; if (v.state === 'verified' && !v.is_demo) return 'verified'; if (v.state === 'demo_verified') return 'demo_only';
  return ['pending', 'format_checked'].includes(v.state) ? 'pending' : 'not_verified';
}
function searchOpenJobs(b, u, res) {
  if (u.db.role !== 'freelancer') return pgErr(res, 404, 'P0002', 'not_found');
  const sort = b.p_sort ?? 'newest'; const bad = (m) => pgErr(res, 400, '22023', m);
  if (!['newest', 'highest_pay'].includes(sort)) return bad('invalid_sort');
  if ((sort === 'highest_pay' || b.p_pay_min_paise != null || b.p_pay_max_paise != null) && !b.p_pay_type) return bad('pay_type_required');
  if (b.p_pay_min_paise != null && b.p_pay_max_paise != null && b.p_pay_min_paise > b.p_pay_max_paise) return bad('invalid_pay_range');
  if (b.p_posted_within_days != null && ![1, 7, 30].includes(b.p_posted_within_days)) return bad('invalid_posted_within');
  const city = (b.p_city ?? '').trim(); if (b.p_remote_only && city) return bad('city_and_remote_conflict');
  const q = (b.p_query ?? '').trim().slice(0, 80).toLowerCase();
  const names = (jobId) => tables.job_skills.filter((s) => s.job_id === jobId).map((s) => tables.skills.find((x) => x.id === s.skill_id)?.name ?? '');
  const top = (j) => j.pay_max_paise ?? j.pay_min_paise;
  // Mirrors public.job_matches_search (migration 20261208100000): every word of the query must start a word in at least
  // one field (title, description, company, skills, industry, role, job type, experience, city, remote / on-site).
  const words = q.split(/\s+/).filter(Boolean);
  const jobMatchesSearch = (j, co, query) => {
    if (esc(j.title).includes(query)) return true; // the whole phrase in the title (previous behaviour)
    const fields = [j.title, j.description ?? '', co?.name ?? '', ...names(j.id),
      tables.industries.find((x) => x.id === j.industry_id)?.name ?? '', tables.job_roles.find((x) => x.id === j.role_id)?.name ?? '',
      String(j.job_type ?? '').replace(/_/g, ' '), String(j.job_type ?? '').replace(/_/g, '-'), String(j.experience_level ?? '').replace(/_/g, ' '),
      j.city ?? '', j.is_remote ? 'remote' : '', !j.is_remote && j.city ? 'on-site onsite' : ''].map(esc);
    // Word-start match, like the SQL helper: "copywri" finds "copywriter"; a stray letter does not match inside words.
    return words.every((w) => {
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`, 'iu'); // query is matched literally
      return fields.some((f) => re.test(f));
    });
  };
  let rows = tables.jobs.filter((j) => j.state === 'open' && new Date(j.deadline_at) > new Date()).filter((j) => {
    const co = tables.companies.find((c) => c.id === j.company_id);
    if (q && !jobMatchesSearch(j, co, q)) return false;
    if (b.p_industry_ids?.length && !b.p_industry_ids.includes(j.industry_id)) return false;
    if (b.p_role_ids?.length && !b.p_role_ids.includes(j.role_id)) return false;
    if (b.p_pay_type && j.pay_type !== b.p_pay_type) return false;
    if (b.p_pay_min_paise != null && !(top(j) >= b.p_pay_min_paise)) return false;
    if (b.p_pay_max_paise != null && !(j.pay_min_paise <= b.p_pay_max_paise)) return false;
    if (city && !esc(j.city ?? '').includes(city.toLowerCase())) return false;
    if (b.p_remote_only && !j.is_remote) return false;
    if (b.p_job_types?.length && !b.p_job_types.includes(j.job_type)) return false;
    if (b.p_levels?.length && !b.p_levels.includes(j.experience_level)) return false;
    if (b.p_posted_within_days != null && !(new Date(j.published_at) >= new Date(Date.now() - b.p_posted_within_days * 86400000))) return false;
    return true;
  });
  rows.sort((x, y) => (sort === 'highest_pay' ? (top(y) ?? -1) - (top(x) ?? -1) : 0) || String(y.published_at).localeCompare(String(x.published_at)) || String(y.id).localeCompare(String(x.id)));
  const limit = Math.min(Math.max(b.p_limit ?? 20, 1), 50), off = Math.min(Math.max(b.p_offset ?? 0, 0), 5000);
  return send(res, 200, { total: rows.length, has_more: off + limit < rows.length, items: rows.slice(off, off + limit).map((j) => ({ id: j.id, company_id: j.company_id, company_name: tables.companies.find((c) => c.id === j.company_id)?.name, company_badge: badgeOf(j.company_id), title: j.title, industry_id: j.industry_id, role_id: j.role_id, experience_level: j.experience_level, job_type: j.job_type, pay_type: j.pay_type, pay_structure: j.pay_structure, pay_min_paise: j.pay_min_paise, pay_max_paise: j.pay_max_paise ?? null, city: j.city ?? null, is_remote: !!j.is_remote, deadline_at: j.deadline_at, published_at: j.published_at, skills: names(j.id).sort().slice(0, 3) })) });
}
function getJobDetailRpc(b, u, res) {
  const j = tables.jobs.find((x) => x.id === b.p_job_id); const applied = tables.applications.some((a) => a.job_id === b.p_job_id && a.freelancer_id === u.id);
  if (u.db.role !== 'freelancer' || !j || !((j.state === 'open' && new Date(j.deadline_at) > new Date()) || applied)) return pgErr(res, 404, 'P0002', 'not_found');
  const co = tables.companies.find((c) => c.id === j.company_id);
  return send(res, 200, { job: { ...jobFull(j), industry: tables.industries.find((i) => i.id === j.industry_id)?.name ?? null, role: tables.job_roles.find((r) => r.id === j.role_id)?.name ?? null },
    company: { id: co.id, name: co.name, description: co.description, website: co.website ?? null, city: co.business_city, badge: badgeOf(co.id) },
    skills: tables.job_skills.filter((s) => s.job_id === j.id).map((s) => { const sk = tables.skills.find((x) => x.id === s.skill_id); return { name: sk.name, requirement: s.requirement, category: tables.industries.find((i) => i.id === sk.industry_id)?.name ?? null }; }),
    accepting_applications: j.state === 'open' && new Date(j.deadline_at) > new Date(), applied, application_id: tables.applications.find((a) => a.job_id === j.id && a.freelancer_id === u.id)?.id ?? null, saved: tables.saved_jobs.some((s) => s.job_id === j.id && s.freelancer_id === u.id), revisions: applied || false ? (j.revisions ?? []).map((r) => ({ revision_no: r.revision_no, reason: r.reason, changes: r.changes, at: r.at })) : [] });
}

// ---- apply preview, saved jobs, reports, Job Offers (mirrors migration 18) ----------------------------------------------------------
const panSatisfied = (uid) => { const v = tables.freelancer_verifications.find((x) => x.freelancer_id === uid); return !!v && ((v.state === 'verified' && !v.is_demo) || (v.state === 'demo_verified' && v.is_demo && settings.environment !== 'production' && settings.allow_demo_verification === true)); };
const jobVisible = (j, uid) => j && ((j.state === 'open' && new Date(j.deadline_at) > new Date()) || tables.applications.some((a) => a.job_id === j.id && a.freelancer_id === uid));
function applyExtras(name, b, u, res) {
  const fail = (st, code, msg) => pgErr(res, st, code, msg); const nf = () => fail(404, 'P0002', 'not_found');
  if (u.db.role !== 'freelancer') return ['save_job', 'unsave_job'].includes(name) ? fail(403, '42501', 'only_freelancers_can_save') : name === 'report_job' ? fail(403, '42501', 'only_freelancers_can_report') : nf();
  const open = (j) => j && j.state === 'open' && new Date(j.deadline_at) > new Date();
  if (name === 'save_job') { const j = tables.jobs.find((x) => x.id === b.p_job_id); if (!open(j)) return fail(400, '23514', 'job_not_open'); if (!tables.saved_jobs.some((s) => s.freelancer_id === u.id && s.job_id === j.id)) tables.saved_jobs.push({ freelancer_id: u.id, job_id: j.id, created_at: new Date(Date.now() + tables.saved_jobs.length).toISOString() }); return send(res, 204); }
  if (name === 'unsave_job') { tables.saved_jobs = tables.saved_jobs.filter((s) => !(s.freelancer_id === u.id && s.job_id === b.p_job_id)); return send(res, 204); }
  if (name === 'list_saved_jobs') {
    const mine = tables.saved_jobs.filter((s) => s.freelancer_id === u.id).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))); const limit = Math.min(Math.max(b.p_limit ?? 25, 1), 50), off = Math.max(b.p_offset ?? 0, 0);
    return send(res, 200, { total: mine.length, has_more: off + limit < mine.length, items: mine.slice(off, off + limit).map((s) => { const j = tables.jobs.find((x) => x.id === s.job_id); return { id: j.id, title: j.title, company_name: tables.companies.find((c) => c.id === j.company_id)?.name, company_badge: badgeOf(j.company_id), pay_type: j.pay_type, pay_structure: j.pay_structure, pay_min_paise: j.pay_min_paise, pay_max_paise: j.pay_max_paise ?? null, city: j.city ?? null, is_remote: !!j.is_remote, job_type: j.job_type, experience_level: j.experience_level, deadline_at: j.deadline_at, saved_at: s.created_at, availability: open(j) ? 'open' : j.state === 'open' ? 'expired' : j.state, applied: tables.applications.some((a) => a.job_id === j.id && a.freelancer_id === u.id), skills: tables.job_skills.filter((x) => x.job_id === j.id).map((x) => tables.skills.find((k) => k.id === x.skill_id)?.name).sort().slice(0, 3) }; }) });
  }
  if (name === 'report_job') {
    const j = tables.jobs.find((x) => x.id === b.p_job_id); if (!['misleading', 'inappropriate', 'discriminatory', 'spam_or_duplicate', 'other'].includes(b.p_reason)) return fail(400, '22023', 'invalid_reason'); if (!jobVisible(j, u.id)) return nf();
    if (tables.job_reports.some((r) => r.job_id === j.id && r.reporter_id === u.id)) return fail(409, '23505', 'already_reported');
    tables.job_reports.push({ job_id: j.id, reporter_id: u.id, reason: b.p_reason, details: (b.p_details ?? '').trim().slice(0, 500) || null, status: 'open', created_at: new Date().toISOString() }); return send(res, 204);
  }
  if (name === 'application_preview') {
    const j = tables.jobs.find((x) => x.id === b.p_job_id); if (!jobVisible(j, u.id)) return nf();
    const blockers = []; const add = (code, message) => blockers.push({ code, message });
    if (j.state !== 'open') add('job_closed', 'This job is no longer open for applications.'); else if (new Date(j.deadline_at) <= new Date()) add('job_expired', 'The application deadline for this job has passed.');
    if (tables.applications.some((a) => a.job_id === j.id && a.freelancer_id === u.id)) add('already_applied', 'You have already applied to this job.');
    if (!panSatisfied(u.id)) add('verification_required', 'Complete your PAN verification step before applying.');
    const cvId = tables.freelancer_private.find((f) => f.freelancer_id === u.id)?.current_cv_version_id; const cv = tables.cv_versions.find((c) => c.id === cvId);
    if (!cv) add('cv_required', 'Add a CV to your profile before applying.');
    const hasProfile = tables.freelancer_profiles.some((f) => f.freelancer_id === u.id) && tables.freelancer_private.some((f) => f.freelancer_id === u.id); if (!hasProfile) add('profile_incomplete', 'Finish your profile details before applying.');
    const v = tables.freelancer_verifications.find((x) => x.freelancer_id === u.id);
    return send(res, 200, { eligible: blockers.length === 0, blockers, job: { id: j.id, title: j.title, state: j.state, company_name: tables.companies.find((c) => c.id === j.company_id)?.name }, cv: cv ? { id: cv.id, original_name: cv.original_name ?? null, size_bytes: cv.size_bytes, uploaded_at: cv.created_at } : null, snapshot: hasProfile ? buildSnapshot(u.id) : null, note_max: 1000, verification: { required: true, state: v?.state ?? 'not_started', satisfied: panSatisfied(u.id) } });
  }
  if (name === 'list_my_applications') {
    const mine = tables.applications.filter((a) => a.freelancer_id === u.id).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))); const limit = Math.min(Math.max(b.p_limit ?? 25, 1), 50), off = Math.max(b.p_offset ?? 0, 0);
    return send(res, 200, { total: mine.length, has_more: off + limit < mine.length, items: mine.slice(off, off + limit).map((a) => { const j = tables.jobs.find((x) => x.id === a.job_id); const h = tables.application_status_history.filter((x) => x.application_id === a.id && x.to_status === a.status && x.reason).pop(); return { id: a.id, status: a.status, applied_at: a.created_at, viewed_at: a.viewed_at ?? null, decided_at: a.decided_at ?? null, job_id: j.id, job_title: j.title, job_open: open(j), company_name: tables.companies.find((c) => c.id === j.company_id)?.name, company_badge: badgeOf(j.company_id), last_reason: h?.reason ?? null, project_id: tables.projects.find((p) => p.application_id === a.id)?.id ?? null }; }) });
  }
  if (name === 'get_my_application') {
    const a = tables.applications.find((x) => x.id === b.p_application_id && x.freelancer_id === u.id); if (!a) return nf(); const j = tables.jobs.find((x) => x.id === a.job_id); const sn = tables.application_snapshots.find((x) => x.application_id === a.id)?.snapshot ?? {}; const cv = tables.cv_versions.find((c) => c.id === a.cv_version_id);
    return send(res, 200, { application: { id: a.id, status: a.status, note: a.note, applied_at: a.created_at, viewed_at: a.viewed_at ?? null, decided_at: a.decided_at ?? null, project_id: tables.projects.find((p) => p.application_id === a.id)?.id ?? null }, job: { id: j.id, title: j.title, state: j.state, accepting: open(j) }, company: { id: j.company_id, name: tables.companies.find((c) => c.id === j.company_id)?.name, badge: badgeOf(j.company_id) }, cv: { original_name: cv?.original_name ?? null, uploaded_at: cv?.created_at }, history: tables.application_status_history.filter((h) => h.application_id === a.id).map((h) => ({ from: h.from_status, to: h.to_status, reason: h.reason, at: h.created_at })), sent: { headline: sn.headline ?? null, city: sn.city ?? null, skills: (sn.skills ?? []).map((s) => s.name), experience: (sn.experience ?? []).map((e) => e.title), portfolio: (sn.portfolio ?? []).map((p) => p.title), phone_shared: !!sn.contact?.phone } });
  }
  return fail(404, 'PGRST202', 'function not found');
}

// ---- generic PostgREST emulation (own-row RLS, a few DB constraints) ---------------------------------------
const OWN = { freelancer_profiles: 'freelancer_id', freelancer_private: 'freelancer_id', experience_entries: 'freelancer_id', freelancer_skills: 'freelancer_id', freelancer_interests: 'freelancer_id', cv_versions: 'freelancer_id', freelancer_verifications: 'freelancer_id', portfolio_items: 'freelancer_id', portfolio_media: 'freelancer_id', freelancer_skill_sectors: 'freelancer_id', portfolio_item_skills: null };
const PUBLIC_READ = ['industries', 'job_roles'];
const parseFilters = (url) => { const f = []; for (const [k, v] of url.searchParams) { if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue; f.push([k, v]); } return f; };
const matches = (row, [k, v]) => {
  const val = row[k]; const s = val === null || val === undefined ? 'null' : String(val);
  if (v.startsWith('eq.')) return s === v.slice(3);
  if (v.startsWith('neq.')) return s !== v.slice(4);
  if (v === 'is.null') return s === 'null';
  if (v === 'not.is.null') return s !== 'null';
  if (v.startsWith('in.')) return v.slice(4, -1).split(',').includes(s);
  return true;
};
const project = (row, sel) => { if (!sel || sel === '*') return { ...row }; const out = {}; for (const c of sel.split(',').map((x) => x.trim())) if (c in row) out[c] = row[c]; return out; };
const MIME = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

async function rest(req, res, url, u, table) {
  const single = (req.headers.accept ?? '').includes('vnd.pgrst.object');
  const prefer = req.headers.prefer ?? '';
  const wantsRows = prefer.includes('return=representation');
  const sel = url.searchParams.get('select');
  const reply = (rows, status = 200) => {
    const out = rows.map((r) => project(r, sel));
    if (single) return out.length === 1 ? send(res, status, out[0]) : send(res, 406, { code: 'PGRST116', message: 'no rows' });
    return send(res, status, out);
  };
  if (!u) return pgErr(res, 401, 'PGRST301', 'JWT invalid or expired');

  // --- profiles (own row; only display_name is writable) ---
  if (table === 'profiles') {
    if (req.method === 'PATCH') { const b = await readBody(req); if ('role' in b || 'account_state' in b || 'id' in b) return pgErr(res, 403, '42501', 'permission denied for table profiles'); if (b.display_name) u.meta.display_name = b.display_name; return send(res, 204); }
    const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
    if (id && id !== u.id) return reply([]);
    if (u.db.profileCount === 0) return reply([]);
    return reply([{ id: u.id, role: u.db.role, display_name: u.meta.display_name ?? 'User', account_state: u.db.state }]);
  }
  if (table === 'rpc/my_company') return send(res, 200, myCompany(u));
  if (table === 'rpc/public_freelancer_profile') { const b = await readBody(req); return send(res, 200, publicProfile(u, b.p_freelancer)); }
  if (table === 'rpc/reorder_profile_items') {
    const b = await readBody(req); if (u.db.role !== 'freelancer') return pgErr(res, 403, '42501', 'only_freelancers_can_edit_profile');
    const list = b.p_kind === 'portfolio' ? tables.portfolio_items : b.p_kind === 'experience' ? tables.experience_entries : null; const ids = b.p_ids ?? [];
    if (!list || !ids.length || new Set(ids).size !== ids.length || !ids.every((x) => list.some((r) => r.id === x && r.freelancer_id === u.id))) return pgErr(res, 400, '22023', 'invalid_items');
    ids.forEach((x, i) => { list.find((r) => r.id === x).sort_order = i + 1; }); return send(res, 204);
  }
  if (table === 'rpc/save_company_details') { const [code, out] = saveCompanyDetails(u, await readBody(req)); return code ? pgErr(res, code === '42501' ? 403 : code === '23505' ? 409 : 400, code, out) : send(res, 200, out); }
  if (['get_job_match', 'list_recommended_jobs', 'dismiss_job_recommendation', 'restore_job_recommendations', 'get_matching_preferences', 'set_matching_preference'].includes(table.replace('rpc/', ''))) return matchingRpc(table.replace('rpc/', ''), await readBody(req), u, res);
  if (['report_job', 'report_company', 'report_applicant', 'report_project_party', 'list_my_reports', 'list_reports', 'get_report', 'moderator_start_review', 'moderator_add_note', 'moderator_resolve_report'].includes(table.replace('rpc/', ''))) return reportsRpc(table.replace('rpc/', ''), await readBody(req), u, res);
  if (['list_my_notifications', 'unread_notification_count', 'mark_notification_read', 'mark_all_notifications_read', 'get_notification_preferences', 'set_notification_preference'].includes(table.replace('rpc/', ''))) return notificationsRpc(table.replace('rpc/', ''), await readBody(req), u, res);
  if (WR_RPC.includes(table.replace('rpc/', ''))) return workroomRpc(table.replace('rpc/', ''), await readBody(req), u, res);
  if (WR_TABLES.includes(table)) return workroomRest(req, res, url, u, table, reply, wantsRows);
  if (['apply_to_job', 'open_application', 'update_application_status', 'hire_applicant', 'get_applicant_detail', 'list_job_applicants', 'get_application_project', 'set_project_state'].includes(table.replace('rpc/', ''))) return applicationsRpc(req, res, table.replace('rpc/', ''), u);
  if (['save_job_draft', 'get_my_job', 'list_my_jobs', 'publish_job', 'close_job', 'revise_job_scope'].includes(table.replace('rpc/', ''))) return jobsRpc(table.replace('rpc/', ''), await readBody(req), u, res);
  if (['save_job', 'unsave_job', 'list_saved_jobs', 'report_job', 'application_preview', 'list_my_applications', 'get_my_application'].includes(table.replace('rpc/', ''))) return applyExtras(table.replace('rpc/', ''), await readBody(req), u, res);
  if (table === 'rpc/search_open_jobs') return searchOpenJobs(await readBody(req), u, res);
  if (table === 'rpc/get_job_detail') return getJobDetailRpc(await readBody(req), u, res);
  if (table === 'rpc/track_job_view') { // analytics: the mock only counts accepted calls (no event store); never fails the caller
    const b = await readBody(req);
    if (u.db.role === 'freelancer' && ['feed', 'recommended', 'saved', 'offers', 'notification', 'direct'].includes(b?.p_source)) analyticsCalls.push({ source: b.p_source, at: Date.now() });
    return send(res, 204);
  }
  if (table === 'user_preferences') { // own row only; a coordinate-like key is refused like the database trigger does
    const mine = tables.user_preferences.find((r) => r.user_id === u.id);
    if (req.method === 'GET' || req.method === 'HEAD') return reply(mine ? [mine] : []);
    const b = await readBody(req); const row = Array.isArray(b) ? b[0] : b;
    if (row.user_id !== u.id) return pgErr(res, 403, '42501', 'new row violates row-level security policy for table "user_preferences"');
    if (Object.keys(row.job_filters ?? {}).some((k) => ['lat', 'lng', 'lon', 'latitude', 'longitude', 'coords', 'coordinates', 'location'].includes(k))) return pgErr(res, 400, '23514', 'precise location cannot be stored in preferences');
    if (mine) mine.job_filters = row.job_filters; else tables.user_preferences.push({ user_id: u.id, job_filters: row.job_filters, updated_at: new Date().toISOString() });
    return send(res, 201);
  }
  if (table === 'jobs') { // only the owner's own DRAFTS can be deleted directly; nothing else is writable
    if (req.method !== 'DELETE') return pgErr(res, 403, '42501', 'permission denied for table jobs');
    const id = (url.searchParams.get('id') ?? '').replace('eq.', ''); const j = ownedJob(u, id);
    if (j && j.state === 'draft') { tables.jobs = tables.jobs.filter((x) => x.id !== id); tables.job_skills = tables.job_skills.filter((s) => s.job_id !== id); }
    return send(res, 204);
  }
  if (table === 'employer_private_notes') { // owner company only; freelancers and other companies see and change nothing
    const mine = tables.companies.find((c) => c.owner_id === u.id); const owns = (n) => u.db.role === 'company' && mine && n.company_id === mine.id;
    if (req.method === 'GET') { const aid = (url.searchParams.get('application_id') ?? '').replace('eq.', ''); return reply(tables.employer_private_notes.filter((n) => owns(n) && (!aid || n.application_id === aid)).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)))); }
    if (req.method === 'POST') {
      const b = await readBody(req); const ap = tables.applications.find((x) => x.id === b.application_id);
      if (!mine || u.db.role !== 'company' || !ap || !ownsJob(u, tables.jobs.find((j) => j.id === ap.job_id)) || b.company_id !== mine.id || b.author_id !== u.id) return pgErr(res, 403, '42501', 'new row violates row-level security policy for table "employer_private_notes"');
      if (!String(b.body ?? '').trim() || String(b.body).length > 2000) return pgErr(res, 400, '23514', 'check constraint');
      tables.employer_private_notes.push({ id: randomUUID(), application_id: b.application_id, company_id: mine.id, author_id: u.id, body: String(b.body).trim(), created_at: new Date(Date.now() + tables.employer_private_notes.length).toISOString() }); return send(res, 201);
    }
    if (req.method === 'DELETE') { const id = (url.searchParams.get('id') ?? '').replace('eq.', ''); tables.employer_private_notes = tables.employer_private_notes.filter((n) => !(n.id === id && owns(n))); return send(res, 204); }
    return pgErr(res, 403, '42501', 'permission denied');
  }
  if (table.startsWith('rpc/')) return pgErr(res, 404, 'PGRST202', 'function not found');
  if (table === 'company_private' || table === 'company_verifications') return pgErr(res, 403, '42501', `permission denied for table ${table}`); // only via my_company()
  if (table === 'company_public') { // the public view: no GSTIN, phone, e-mail, address, owner
    const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
    return reply(tables.companies.filter((c) => !id || c.id === id).map((c) => ({ id: c.id, name: c.name, description: c.description, industry_id: c.industry_id ?? null, website: c.website ?? null, logo_path: c.logo_path ?? null, size_band: c.size_band ?? null, business_city: c.business_city, verification_badge: badgeOf(c.id), social_links: c.social_links ?? [] })));
  }
  if (table === 'companies') {
    // select: public columns only (no owner_id); update: only the owner's own row, only granted columns
    const { owner_id, ...cols } = tables.companies[0] ?? {};
    void cols;
    const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
    if (req.method === 'PATCH') {
      const b = await readBody(req); const allowed = ['description', 'industry_id', 'website', 'logo_path', 'size_band', 'social_links'];
      if (Object.keys(b).some((k) => !allowed.includes(k))) return pgErr(res, 403, '42501', 'permission denied for table companies');
      const c = tables.companies.find((x) => x.id === id && x.owner_id === u.id); if (!c) return send(res, 204); // RLS: not your row => 0 rows updated
      if (b.website && !/^https:\/\//.test(b.website)) return pgErr(res, 400, '23514', 'check constraint "companies_website_check"');
      if (b.social_links && (b.social_links.length > 5 || b.social_links.some((l) => !/^https:\/\/\S+$/.test(l)))) return pgErr(res, 400, '23514', 'check constraint "companies_social_links_check"');
      Object.assign(c, b); return send(res, 204);
    }
    return reply(tables.companies.filter((c) => !id || c.id === id).map(({ owner_id: _o, ...pub }) => pub));
  }
  if (table === 'app_settings') { const key = (url.searchParams.get('key') ?? '').replace('eq.', ''); const v = settings[key]; return reply(v === undefined ? [] : [{ key, value: v }]); }
  if (table === 'projects') { // mirrors projects_select: only the hired freelancer or the owning company; no client writes
    if (req.method !== 'GET' && req.method !== 'HEAD') return pgErr(res, 403, '42501', 'permission denied for table projects');
    let list = tables.projects.filter((p) => wrMember(u, p) && parseFilters(url).every((f) => matches(p, f)));
    list = [...list].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));
    const limit = Number(url.searchParams.get('limit')); if (limit) list = list.slice(0, limit);
    return reply(list.map(({ id, title, state, start_date, due_date, created_at }) => ({ id, title, state, start_date: start_date ?? null, due_date: due_date ?? null, created_at })));
  }
  if (PUBLIC_READ.includes(table)) { const rows = (tables[table] ?? []); return reply(rows.filter((r) => parseFilters(url).every((f) => matches(r, f)))); }
  if (['applications', 'application_snapshots', 'saved_jobs', 'job_reports'].includes(table) && req.method !== 'GET' && req.method !== 'HEAD') return pgErr(res, 403, '42501', `permission denied for table ${table}`); // RPC only
  if (table === 'applications') return reply(u.db.role === 'freelancer' ? tables.applications.filter((a) => a.freelancer_id === u.id) : tables.applications.filter((a) => ownsJob(u, tables.jobs.find((j) => j.id === a.job_id))));
  if (table === 'application_snapshots') return reply(tables.application_snapshots.filter((sn) => { const a = tables.applications.find((x) => x.id === sn.application_id); return a.freelancer_id === u.id || ownsJob(u, tables.jobs.find((j) => j.id === a.job_id)); }));
  if (!(table in tables)) return pgErr(res, 404, 'PGRST205', 'not found');

  const own = OWN[table]; const rows = tables[table];
  const visible = (r) => table === 'skills' ? (r.status === 'active' || r.suggested_by === u.id) : table === 'portfolio_item_skills' ? tables.portfolio_items.some((i) => i.id === r.item_id && i.freelancer_id === u.id) : r[own] === u.id;
  const filters = parseFilters(url);
  const mine = () => rows.filter((r) => visible(r) && filters.every((f) => matches(r, f)));

  if (req.method === 'GET' || req.method === 'HEAD') {
    let list = mine();
    const order = url.searchParams.get('order'); if (order) { const keys = order.split(',').map((o) => o.split('.')); list = [...list].sort((a, b) => { for (const [col, dir] of keys) { if (a[col] === b[col]) continue; return (a[col] > b[col] ? 1 : -1) * (dir === 'desc' ? -1 : 1); } return 0; }); }
    const limit = Number(url.searchParams.get('limit')); if (limit) list = list.slice(0, limit);
    if (req.method === 'HEAD') { res.writeHead(200, { 'content-range': `*/${list.length}` }); return res.end(); }
    return reply(list);
  }

  if (table === 'freelancer_verifications') return pgErr(res, 403, '42501', 'permission denied for table freelancer_verifications');
  const b = await readBody(req);

  if (req.method === 'POST') {
    const items = Array.isArray(b) ? b : [b]; const created = [];
    for (const item of items) {
      const row = { ...item };
      if (table === 'skills') {
        if (row.suggested_by !== u.id) return pgErr(res, 403, '42501', 'new row violates row-level security policy for table "skills"');
        if ('status' in row) return pgErr(res, 403, '42501', 'permission denied for table skills');
        if (rows.some((r) => r.name.trim().toLowerCase() === String(row.name).trim().toLowerCase())) return pgErr(res, 409, '23505', 'duplicate key value violates unique constraint "skills_name_unique"');
        row.id = randomUUID(); row.status = 'pending'; row.industry_id = row.industry_id ?? null;
      } else if (table === 'portfolio_item_skills') {
        if (!tables.portfolio_items.some((i) => i.id === row.item_id && i.freelancer_id === u.id)) return pgErr(res, 403, '42501', 'new row violates row-level security policy for table portfolio_item_skills');
        if (rows.some((r) => r.item_id === row.item_id && r.skill_id === row.skill_id)) return pgErr(res, 409, '23505', 'duplicate key');
      } else {
        if (row[own] !== u.id) return pgErr(res, 403, '42501', `new row violates row-level security policy for table "${table}"`);
        if (['freelancer_profiles', 'freelancer_private', 'freelancer_skills', 'cv_versions', 'experience_entries', 'freelancer_interests', 'portfolio_items', 'portfolio_media', 'freelancer_skill_sectors'].includes(table) && u.db.role !== 'freelancer') return pgErr(res, 403, '42501', 'new row violates row-level security policy');
      }
      if (['experience_entries', 'freelancer_interests', 'cv_versions', 'portfolio_items', 'portfolio_media'].includes(table)) row.id = randomUUID();
      row.created_at = new Date().toISOString();
      // ---- constraints mirroring the migrations ----
      if (table === 'freelancer_profiles') {
        if (rows.some((r) => r.freelancer_id === u.id)) return pgErr(res, 409, '23505', 'duplicate key');
        if (!row.city || row.city.length > 80 || !['employed', 'unemployed', 'student', 'freelancing'].includes(row.employment_status)) return pgErr(res, 400, '23514', 'check violation');
        row.profile_visibility = 'application_only';
        tables.freelancer_verifications.push({ freelancer_id: u.id, kind: 'pan', state: 'not_started', provider: null, provider_reference: null, is_demo: false, consent_id: null, result_meta: null, failure_code: null, format_checked_at: null, submitted_at: null, verified_at: null, updated_at: row.created_at });
      }
      if (table === 'freelancer_private') {
        if (rows.some((r) => r.freelancer_id === u.id)) return pgErr(res, 409, '23505', 'duplicate key');
        const err = checkPrivate(row); if (err) return pgErr(res, err[0], err[1], err[2]);
        row.current_cv_version_id = null;
      }
      if (table === 'experience_entries') { const err = checkExperience(row); if (err) return pgErr(res, 400, '23514', err); row.archived_at = null; row.sort_order ??= 0; row.visibility ??= 'application_only'; row.responsibilities ??= null; row.outcomes ??= null; if (rows.filter((r) => r.freelancer_id === u.id).length >= 50) return pgErr(res, 400, '23514', 'profile_item_limit'); }
      if (table === 'portfolio_items') {
        if (rows.filter((r) => r.freelancer_id === u.id).length >= 50) return pgErr(res, 400, '23514', 'profile_item_limit');
        Object.assign(row, { tools: row.tools ?? [], outcome: row.outcome ?? null, outcome_confirmed: row.outcome_confirmed ?? false, is_redacted: row.is_redacted ?? false, public_url: row.public_url ?? null, visibility: row.visibility ?? 'private', archived_at: null, sort_order: row.sort_order ?? 0, problem_brief: row.problem_brief ?? null, deliverables_text: row.deliverables_text ?? null, period_start: row.period_start ?? null, period_end: row.period_end ?? null });
        const err = checkPortfolio(row); if (err) return pgErr(res, 400, '23514', err);
      }
      if (table === 'portfolio_media') {
        const item = tables.portfolio_items.find((i) => i.id === row.item_id && i.freelancer_id === u.id); if (!item) return pgErr(res, 403, '42501', 'new row violates row-level security policy for table portfolio_media');
        if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(row.mime_type) || !(row.size_bytes >= 1 && row.size_bytes <= 10485760) || !String(row.storage_path).startsWith(`${u.id}/`)) return pgErr(res, 400, '23514', 'check violation');
        if (rows.filter((r) => r.item_id === row.item_id).length >= 6) return pgErr(res, 400, '23514', 'profile_item_limit');
      }
      if (table === 'freelancer_skill_sectors') {
        if (!tables.freelancer_skills.some((r) => r.freelancer_id === u.id && r.skill_id === row.skill_id)) return pgErr(res, 400, '23503', 'foreign key violation');
        if (rows.some((r) => r.freelancer_id === u.id && r.skill_id === row.skill_id && r.industry_id === row.industry_id)) return pgErr(res, 409, '23505', 'duplicate key');
        if (rows.filter((r) => r.freelancer_id === u.id && r.skill_id === row.skill_id).length >= 5) return pgErr(res, 400, '23514', 'profile_item_limit');
      }
      if (table === 'freelancer_skills' && rows.some((r) => r.freelancer_id === u.id && r.skill_id === row.skill_id)) return pgErr(res, 409, '23505', 'duplicate key');
      if (table === 'freelancer_interests') { row.role_id = row.role_id ?? null; if (rows.some((r) => r.freelancer_id === u.id && r.industry_id === row.industry_id)) return pgErr(res, 409, '23505', 'duplicate key'); }
      if (table === 'cv_versions') {
        if (!MIME.includes(row.mime_type)) return pgErr(res, 400, '23514', 'check violation');
        if (!(row.size_bytes >= 1 && row.size_bytes <= 5242880)) return pgErr(res, 400, '23514', 'check violation');
        if (!String(row.storage_path).startsWith(`${u.id}/`)) return pgErr(res, 400, '23514', 'check violation');
        row.hidden_at = null;
      }
      rows.push(row); created.push(row);
    }
    if (wantsRows) return reply(created, 201);
    return send(res, 201);
  }

  if (req.method === 'PATCH') {
    const targets = mine(); if (targets.length === 0) return send(res, wantsRows ? 200 : 204, wantsRows ? [] : undefined);
    for (const row of targets) {
      const next = { ...row, ...b };
      if (table === 'freelancer_private') {
        if (!Object.keys(b).every((k) => ['phone', 'age_years', 'current_cv_version_id', 'legal_name'].includes(k))) return pgErr(res, 403, '42501', 'permission denied for table freelancer_private');
        if ('current_cv_version_id' in b && b.current_cv_version_id !== null && !tables.cv_versions.some((c) => c.id === b.current_cv_version_id && c.freelancer_id === u.id)) return pgErr(res, 403, '42501', 'cv version does not belong to this freelancer');
        const err = checkPrivate(next); if (err) return pgErr(res, err[0], err[1], err[2]);
      }
      if (table === 'freelancer_profiles' && !Object.keys(b).every((k) => ['headline', 'summary', 'city', 'employment_status', 'experience_summary', 'availability_note', 'profile_visibility'].includes(k))) return pgErr(res, 403, '42501', 'permission denied for table freelancer_profiles');
      if (table === 'cv_versions' && !Object.keys(b).every((k) => k === 'hidden_at')) return pgErr(res, 403, '42501', 'permission denied for table cv_versions');
      if (table === 'experience_entries') { const err = checkExperience(next); if (err) return pgErr(res, 400, '23514', err); }
      if (table === 'portfolio_items') { if ('freelancer_id' in b || 'id' in b) return pgErr(res, 403, '42501', 'permission denied for table portfolio_items'); const err = checkPortfolio(next); if (err) return pgErr(res, 400, '23514', err); }
      if (table === 'portfolio_media' || table === 'freelancer_skill_sectors') return pgErr(res, 403, '42501', `permission denied for table ${table}`);
      Object.assign(row, b);
    }
    return wantsRows ? reply(targets) : send(res, 204);
  }

  if (req.method === 'DELETE') {
    const doomed = new Set(mine());
    tables[table] = rows.filter((r) => !doomed.has(r));
    return send(res, 204);
  }
  return send(res, 405, {});
}
function checkPrivate(r) {
  if (!/^\+[1-9][0-9]{7,14}$/.test(String(r.phone))) return [400, '23514', 'check constraint "freelancer_private_phone_check"'];
  if (settings.min_freelancer_age === undefined) return [400, '55000', 'min_freelancer_age is not configured'];
  if (!(r.age_years >= 1 && r.age_years <= 120)) return [400, '23514', 'check violation'];
  if (r.age_years < settings.min_freelancer_age) return [400, '23514', 'below the minimum eligible age'];
  return null;
}
function checkPortfolio(r) {
  if (!r.title || r.title.length > 120 || !r.summary || !r.contribution_role) return 'required text';
  if (r.outcome && !r.outcome_confirmed) return 'portfolio_outcome_needs_confirmation';
  if (r.public_url && !/^https:\/\//.test(r.public_url)) return 'public_url must be https';
  if (r.period_end && r.period_start && r.period_end < r.period_start) return 'period';
  return null;
}
// public_freelancer_profile (mirrors migration 14): owner preview, or a company when the profile is shown
function publicProfile(viewer, id) {
  const self = viewer.id === id; const fp = tables.freelancer_profiles.find((f) => f.freelancer_id === id);
  if (!fp || !(self || (viewer.db.role === 'company' && ['logged_in', 'public'].includes(fp.profile_visibility)))) return null;
  const user = [...users.values()].find((x) => x.id === id); const ind = (i) => tables.industries.find((x) => x.id === i)?.name;
  const shown = (r) => !r.archived_at && ['logged_in', 'public'].includes(r.visibility);
  return {
    id, preview: self, visible_to_companies: ['logged_in', 'public'].includes(fp.profile_visibility), source_label: 'Freelancer supplied',
    display_name: user?.meta.display_name ?? 'User', headline: fp.headline ?? null, summary: fp.summary ?? null, city: fp.city,
    employment_status: fp.employment_status, experience_summary: fp.experience_summary ?? null, availability_note: fp.availability_note ?? null,
    skills: tables.freelancer_skills.filter((r) => r.freelancer_id === id).map((r) => ({ r, s: tables.skills.find((x) => x.id === r.skill_id) })).filter(({ s }) => s?.status === 'active')
      .map(({ r, s }) => ({ name: s.name, level: r.level ?? null, years: r.years ?? null, sectors: tables.freelancer_skill_sectors.filter((x) => x.freelancer_id === id && x.skill_id === r.skill_id).map((x) => ind(x.industry_id)).sort() })),
    experience: tables.experience_entries.filter((e) => e.freelancer_id === id && shown(e)).sort((a, b) => a.sort_order - b.sort_order)
      .map((e) => ({ title: e.title, organisation_label: e.organisation_label ?? null, start_date: e.start_date, end_date: e.end_date ?? null, is_current: e.is_current, description: e.description ?? null, responsibilities: e.responsibilities ?? null, outcomes: e.outcomes ?? null })),
    portfolio: tables.portfolio_items.filter((i) => i.freelancer_id === id && shown(i)).sort((a, b) => a.sort_order - b.sort_order).map((i) => ({
      id: i.id, title: i.title, summary: i.summary, problem_brief: i.problem_brief, contribution_role: i.contribution_role, deliverables_text: i.deliverables_text,
      tools: i.tools, period_start: i.period_start, period_end: i.period_end, outcome: i.outcome_confirmed ? i.outcome : null, public_url: i.public_url, is_redacted: i.is_redacted,
      skills: tables.portfolio_item_skills.filter((x) => x.item_id === i.id).map((x) => tables.skills.find((s) => s.id === x.skill_id)?.name).filter(Boolean),
      media: tables.portfolio_media.filter((m) => m.item_id === i.id).map((m) => ({ id: m.id, kind: m.kind, mime_type: m.mime_type, ref: self ? m.storage_path : null })) })),
  };
}
function checkExperience(r) {
  if (!r.title || r.title.length > 120) return 'title';
  if (r.end_date && r.end_date < r.start_date) return 'end before start';
  if (r.is_current && r.end_date) return 'current with end';
  return null;
}

// ---- notifications (mirrors migration 23; created only by server-side events, never by a client payload) ------------------------------------
const NCAT = { new_matching_job: 'matching_jobs', application_status_changed: 'application_updates', job_scope_changed: 'application_updates', new_application: 'new_applications', job_deadline_approaching: 'deadline_reminders', task_due_soon: 'deadline_reminders', task_overdue: 'deadline_reminders', task_assigned: 'tasks', task_due_changed: 'tasks', project_message: 'messages', deliverable_submitted: 'deliverables', revision_requested: 'deliverables', deliverable_approved: 'deliverables', milestone_status_changed: 'milestones', project_completed: 'project_status', project_cancelled: 'project_status' };
const NCATS = ['matching_jobs', 'application_updates', 'new_applications', 'deadline_reminders', 'tasks', 'messages', 'deliverables', 'milestones', 'project_status'];
let nClock = 0; const nNow = () => new Date(Date.now() + (nClock++)).toISOString();
const prefRow = (uid) => tables.user_preferences.find((r) => r.user_id === uid);
function mockNotify(uid, type, title, body, route, entityType, entityId, dedupe) {
  if (!uid || prefRow(uid)?.notification_prefs?.[NCAT[type]] === false) return; // unwanted categories are never created
  if (tables.notifications.some((n) => n.recipient_id === uid && n.dedupe_key === dedupe)) return; // retried events do not duplicate
  tables.notifications.push({ id: randomUUID(), recipient_id: uid, type, title: title.slice(0, 120), body: body.slice(0, 200), route, entity_type: entityType, entity_id: entityId, dedupe_key: dedupe, read_at: null, created_at: nNow() });
}
function notifAccessible(uid, type, id) {
  if (!id) return true;
  const member = (p) => !!p && (p.freelancer_id === uid || tables.companies.some((c) => c.id === p.company_id && c.owner_id === uid));
  if (type === 'project') return member(projOf(id));
  if (type === 'task') { const t = tables.project_tasks.find((x) => x.id === id); return !!t && member(projOf(t.project_id)); }
  if (type === 'milestone') { const t = tables.project_milestones.find((x) => x.id === id); return !!t && member(projOf(t.project_id)); }
  if (type === 'deliverable') { const t = tables.deliverables.find((x) => x.id === id); return !!t && member(projOf(t.project_id)); }
  if (type === 'application') { const a = tables.applications.find((x) => x.id === id); const j = a && tables.jobs.find((x) => x.id === a.job_id); return !!a && (a.freelancer_id === uid || tables.companies.some((c) => c.id === j.company_id && c.owner_id === uid)); }
  if (type === 'job') { const j = tables.jobs.find((x) => x.id === id); return !!j && (tables.companies.some((c) => c.id === j.company_id && c.owner_id === uid) || (j.state === 'open' && new Date(j.deadline_at) > new Date()) || tables.applications.some((a) => a.job_id === j.id && a.freelancer_id === uid)); }
  return false;
}
function notificationsRpc(name, b, u, res) {
  const mine = tables.notifications.filter((n) => n.recipient_id === u.id); const unread = mine.filter((n) => !n.read_at).length;
  if (name === 'unread_notification_count') return send(res, 200, unread);
  if (name === 'list_my_notifications') {
    const limit = Math.min(Math.max(b.p_limit ?? 25, 1), 50);
    const all = mine.filter((n) => (!b.p_unread_only || !n.read_at) && (!b.p_before_at || n.created_at < b.p_before_at || (n.created_at === b.p_before_at && n.id < (b.p_before_id ?? '')))).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)) || String(y.id).localeCompare(String(x.id)));
    return send(res, 200, { has_more: all.length > limit, unread_count: unread, items: all.slice(0, limit).map((n) => { const ok = notifAccessible(u.id, n.entity_type, n.entity_id);
      return { id: n.id, type: n.type, category: NCAT[n.type] ?? 'other', at: n.created_at, read_at: n.read_at, available: ok, title: ok ? n.title : 'Update no longer available', body: ok ? n.body : 'This update is about something you can no longer open.', route: ok ? n.route : null, entity_type: ok ? n.entity_type : null }; }) });
  }
  if (name === 'mark_notification_read') { const n = mine.find((x) => x.id === b.p_id); if (!n) return pgErr(res, 404, 'P0002', 'not_found'); n.read_at ??= nNow(); return send(res, 204); }
  if (name === 'mark_all_notifications_read') { let c = 0; for (const n of mine) if (!n.read_at) { n.read_at = nNow(); c++; } return send(res, 200, c); }
  if (name === 'get_notification_preferences') return send(res, 200, Object.fromEntries(NCATS.map((c) => [c, prefRow(u.id)?.notification_prefs?.[c] !== false])));
  if (name === 'set_notification_preference') {
    if (!NCATS.includes(b.p_category) || typeof b.p_enabled !== 'boolean') return pgErr(res, 400, '22023', 'invalid_notification_preference');
    let r = prefRow(u.id); if (!r) { r = { user_id: u.id, job_filters: {}, updated_at: new Date().toISOString() }; tables.user_preferences.push(r); } r.notification_prefs = { ...(r.notification_prefs ?? {}), [b.p_category]: b.p_enabled }; return send(res, 204);
  }
  return pgErr(res, 404, 'PGRST202', 'function not found');
}
// test control: what the scheduled reminder function does (job deadlines within 48h, tasks due soon / overdue), idempotent per item and date
function runReminders() {
  const out = { job_deadlines: 0, tasks_due_soon: 0, tasks_overdue: 0 }; const count = () => tables.notifications.length; const today = new Date().toISOString().slice(0, 10);
  for (const j of tables.jobs) { const c = tables.companies.find((x) => x.id === j.company_id); const dl = new Date(j.deadline_at); if (c && j.state === 'open' && dl > new Date() && dl <= new Date(Date.now() + 48 * 3600000)) { const n = count(); mockNotify(c.owner_id, 'job_deadline_approaching', 'Application deadline approaching', `"${j.title}" stops accepting applications on ${dl.toISOString().slice(0, 10)} (UTC)`, `/company/jobs/${j.id}`, 'job', j.id, `deadline:${j.id}:${dl.toISOString().slice(0, 10)}`); out.job_deadlines += count() - n; } }
  for (const t of tables.project_tasks) {
    const p = projOf(t.project_id); if (!t.assignee_id || t.status === 'done' || !p || !wrOpen(p) || !t.due_date) continue;
    if (t.due_date >= today && t.due_date <= new Date(Date.now() + 86400000).toISOString().slice(0, 10)) { const n = count(); mockNotify(t.assignee_id, 'task_due_soon', 'Task due soon', `"${t.title}" is due on ${t.due_date}`, `/projects/${p.id}/tasks`, 'task', t.id, `task_due_soon:${t.id}:${t.due_date}`); out.tasks_due_soon += count() - n; }
    else if (t.due_date < today) { const n = count(); mockNotify(t.assignee_id, 'task_overdue', 'Task overdue', `"${t.title}" was due on ${t.due_date}`, `/projects/${p.id}/tasks`, 'task', t.id, `task_overdue:${t.id}:${t.due_date}`); out.tasks_overdue += count() - n; }
  }
  return out;
}

// ---- job matching (mirrors migration 25: facts only, no score; documented ordering; dismissals; preferences) --------------------------------
function expYears(fid) {
  const es = tables.experience_entries.filter((e) => e.freelancer_id === fid && !e.archived_at).map((e) => [new Date(e.start_date).getTime(), e.end_date ? new Date(e.end_date).getTime() : Date.now()]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (!es.length) return null; let total = 0; let cur = null;
  for (const [s0, e0] of es) { if (!cur || s0 > cur[1]) { if (cur) total += cur[1] - cur[0]; cur = [s0, e0]; } else cur[1] = Math.max(cur[1], e0); }
  total += cur[1] - cur[0]; return Math.round((total / 86400000 / 365.25) * 10) / 10;
}
const mProfile = (fid) => { const hs = tables.freelancer_skills.some((x) => x.freelancer_id === fid), hi = tables.freelancer_interests.some((x) => x.freelancer_id === fid), he = tables.experience_entries.some((x) => x.freelancer_id === fid && !x.archived_at); return { has_skills: hs, has_interests: hi, has_experience: he, enough: hs || hi, missing: [!hs && 'skills', !hi && 'interests', !he && 'experience'].filter(Boolean) }; };
const mPrefs = (fid) => tables.user_preferences.find((r) => r.user_id === fid);
const mSaved = (fid) => (mPrefs(fid)?.matching_prefs?.use_saved_filters === false ? null : mPrefs(fid)?.job_filters ?? null);
function computeMatch(fid, j, pf) {
  const fp = tables.freelancer_profiles.find((x) => x.freelancer_id === fid); const mine = new Set(tables.freelancer_skills.filter((x) => x.freelancer_id === fid).map((x) => x.skill_id));
  const js = tables.job_skills.filter((x) => x.job_id === j.id).map((x) => ({ ...x, name: tables.skills.find((s) => s.id === x.skill_id)?.name })).sort((a, b) => a.name.localeCompare(b.name));
  const req = js.filter((x) => x.requirement === 'required'), pre = js.filter((x) => x.requirement === 'preferred'); const rf = req.filter((x) => mine.has(x.skill_id)), pfnd = pre.filter((x) => mine.has(x.skill_id));
  const ints = tables.freelancer_interests.filter((x) => x.freelancer_id === fid);
  const role = !ints.length ? 'unknown' : ints.some((i) => i.role_id != null && i.role_id === j.role_id) ? 'role' : ints.some((i) => i.industry_id === j.industry_id) ? 'industry' : 'none';
  const yrs = expYears(fid); const lvl = j.experience_level;
  const exp = yrs === null || !lvl ? 'unknown' : lvl === 'fresher' ? (yrs < 1 ? 'match' : 'above') : lvl === 'years_1_3' ? (yrs < 1 ? 'below' : yrs <= 3 ? 'match' : 'above') : (yrs >= 3 ? 'match' : 'below');
  const remoteOnly = pf?.remoteOnly === true; const prefCity = String(pf?.city ?? '').trim() || null; let loc, src = null;
  if (j.is_remote) loc = 'remote_ok'; else if (remoteOnly) { loc = 'remote_only_conflict'; src = 'saved_filter'; } else if (!j.city) loc = 'unknown';
  else if (prefCity) { loc = j.city.toLowerCase().includes(prefCity.toLowerCase()) ? 'same_city' : 'different_city'; src = 'saved_filter'; } else { loc = j.city.trim().toLowerCase() === String(fp.city).trim().toLowerCase() ? 'same_city' : 'different_city'; src = 'profile_city'; }
  const payType = pf?.payType || null; const payMin = /^[0-9]{1,9}(\.[0-9]{1,2})?$/.test(pf?.payMin ?? '') ? Math.round(Number(pf.payMin) * 100) : null;
  const pay = !payType ? 'no_preference' : j.pay_type !== payType ? 'not_comparable' : payMin === null ? 'type_matches' : (j.pay_max_paise ?? j.pay_min_paise) >= payMin ? 'meets' : 'below';
  const conflicts = (['different_city', 'remote_only_conflict'].includes(loc) ? 1 : 0) + (exp === 'below' ? 1 : 0) + (pay === 'below' ? 1 : 0);
  return { job_id: j.id, skills: { required_total: req.length, required_found: rf.length, required_found_names: rf.map((x) => x.name), required_missing_names: req.filter((x) => !mine.has(x.skill_id)).map((x) => x.name), preferred_total: pre.length, preferred_found: pfnd.length, preferred_found_names: pfnd.map((x) => x.name), preferred_missing_names: pre.filter((x) => !mine.has(x.skill_id)).map((x) => x.name) },
    role: { status: role }, experience: { job_level: lvl, years: yrs, status: exp }, location: { status: loc, job_city: j.city ?? null, job_remote: !!j.is_remote, profile_city: fp.city, source: src, prefers_remote: remoteOnly, compared_city: prefCity ?? fp.city },
    pay: { status: pay, job_pay_type: j.pay_type, preferred_pay_type: payType }, timing: { published_at: j.published_at, deadline_at: j.deadline_at, days_until_deadline: Math.max(0, Math.ceil((new Date(j.deadline_at) - Date.now()) / 86400000)) }, conflicts,
    candidate: rf.length > 0 || role === 'role' || role === 'industry' || pfnd.length > 0, order: { required_tier: req.length > 0 && rf.length === req.length ? 0 : rf.length > 0 ? 1 : 2, role_tier: role === 'role' ? 0 : role === 'industry' ? 1 : 2, preferred_found: pfnd.length, conflicts } };
}
function matchingRpc(name, b, u, res) {
  const nf = () => pgErr(res, 404, 'P0002', 'not_found'); const bad = (c, m) => pgErr(res, 400, c, m);
  if (u.db.role !== 'freelancer') return nf(); const pr = mPrefs(u.id);
  if (name === 'get_matching_preferences') return send(res, 200, { enabled: pr?.matching_prefs?.enabled !== false, use_saved_filters: pr?.matching_prefs?.use_saved_filters !== false });
  if (name === 'set_matching_preference') { if (!['enabled', 'use_saved_filters'].includes(b.p_key) || typeof b.p_value !== 'boolean') return bad('22023', 'invalid_matching_preference'); let r = pr; if (!r) { r = { user_id: u.id, job_filters: {}, updated_at: new Date().toISOString() }; tables.user_preferences.push(r); } r.matching_prefs = { ...(r.matching_prefs ?? {}), [b.p_key]: b.p_value }; return send(res, 204); }
  if (name === 'dismiss_job_recommendation') { const j = tables.jobs.find((x) => x.id === b.p_job_id); if (!j || j.state !== 'open') return nf(); if (!tables.job_recommendation_dismissals.some((d) => d.freelancer_id === u.id && d.job_id === j.id)) tables.job_recommendation_dismissals.push({ freelancer_id: u.id, job_id: j.id }); return send(res, 204); }
  if (name === 'restore_job_recommendations') { const before = tables.job_recommendation_dismissals.length; tables.job_recommendation_dismissals = tables.job_recommendation_dismissals.filter((d) => !(d.freelancer_id === u.id && (!b.p_job_id || d.job_id === b.p_job_id))); return send(res, 200, before - tables.job_recommendation_dismissals.length); }
  if (name === 'get_job_match') { const j = tables.jobs.find((x) => x.id === b.p_job_id); if (!j || !((j.state === 'open' && new Date(j.deadline_at) > new Date()) || tables.applications.some((a) => a.job_id === j.id && a.freelancer_id === u.id))) return nf(); return send(res, 200, { match: computeMatch(u.id, j, mSaved(u.id)), profile: mProfile(u.id) }); }
  if (name === 'list_recommended_jobs') {
    const limit = Math.min(Math.max(b.p_limit ?? 10, 1), 25), off = Math.min(Math.max(b.p_offset ?? 0, 0), 500); const enabled = pr?.matching_prefs?.enabled !== false; const prof = mProfile(u.id); const dc = tables.job_recommendation_dismissals.filter((d) => d.freelancer_id === u.id).length;
    if (!enabled || !prof.enough) return send(res, 200, { enabled, profile: prof, total: 0, has_more: false, items: [], dismissed_count: dc });
    const cands = tables.jobs.filter((j) => j.state === 'open' && new Date(j.deadline_at) > new Date() && !tables.applications.some((a) => a.job_id === j.id && a.freelancer_id === u.id) && !tables.job_recommendation_dismissals.some((d) => d.freelancer_id === u.id && d.job_id === j.id)).map((j) => ({ j, m: computeMatch(u.id, j, mSaved(u.id)) })).filter((x) => x.m.candidate)
      .sort((a, c) => a.m.order.required_tier - c.m.order.required_tier || a.m.order.role_tier - c.m.order.role_tier || c.m.order.preferred_found - a.m.order.preferred_found || a.m.order.conflicts - c.m.order.conflicts || String(c.j.published_at).localeCompare(String(a.j.published_at)) || String(a.j.deadline_at).localeCompare(String(c.j.deadline_at)) || a.j.id.localeCompare(c.j.id));
    return send(res, 200, { enabled: true, profile: prof, total: cands.length, has_more: off + limit < cands.length, dismissed_count: dc, items: cands.slice(off, off + limit).map(({ j, m }) => ({ id: j.id, company_id: j.company_id, company_name: tables.companies.find((c) => c.id === j.company_id)?.name, company_badge: badgeOf(j.company_id), title: j.title, industry_id: j.industry_id, role_id: j.role_id, experience_level: j.experience_level, job_type: j.job_type, pay_type: j.pay_type, pay_structure: j.pay_structure, pay_min_paise: j.pay_min_paise, pay_max_paise: j.pay_max_paise ?? null, city: j.city ?? null, is_remote: !!j.is_remote, deadline_at: j.deadline_at, published_at: j.published_at, skills: tables.job_skills.filter((x) => x.job_id === j.id && x.requirement === 'required').map((x) => tables.skills.find((s) => s.id === x.skill_id)?.name).sort().slice(0, 3), match: m })) });
  }
  return pgErr(res, 404, 'PGRST202', 'function not found');
}

// ---- reports and moderation (mirrors migration 24; reports are private, moderators record every step, nothing is enforced) -----------------
const R_CATS = ['fake_or_misleading_job', 'unrealistic_pay_or_terms', 'unpaid_production_work', 'advance_fee_or_suspicious_payment', 'off_platform_pressure', 'misrepresented_profile_or_work', 'harassment_abuse_inappropriate', 'spam_or_duplicate', 'other'];
const R_OUTCOMES = ['escalated_to_team', 'warning_recommended', 'closure_recommended'];
let rClock = 0; const rNow = () => new Date(Date.now() + (rClock++)).toISOString();
const rLive = (r) => ['open', 'reviewing'].includes(r.state);
function createMockReport(u, res, { type, jobId = null, userId = null, companyId = null, ctxType, ctxId, category, details }) {
  if (!R_CATS.includes(category) || (type === 'job' && category === 'misrepresented_profile_or_work')) return pgErr(res, 400, '22023', 'invalid_category');
  if (userId === u.id) return pgErr(res, 400, '22023', 'cannot_report_self');
  if (tables.reports.filter((r) => r.reporter_id === u.id && Date.now() - new Date(r.created_at).getTime() < 86400000).length >= 10) return pgErr(res, 429, '54000', 'report_limit');
  if (tables.reports.some((r) => r.reporter_id === u.id && rLive(r) && (type === 'job' ? r.job_id === jobId : r.target_user_id === userId))) return pgErr(res, 409, '23505', 'already_reported');
  const row = { id: randomUUID(), reference: 'RPT-' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase(), reporter_id: u.id, target_type: type, job_id: jobId, target_user_id: userId, target_company_id: companyId, context_type: ctxType, context_id: ctxId, category, details: String(details ?? '').trim().slice(0, 1000) || null, state: 'open', created_at: rNow(), reviewed_at: null };
  tables.reports.push(row); return send(res, 200, { id: row.id, reference: row.reference, created_at: row.created_at });
}
function reportTarget(r) {
  if (r.target_type === 'job') { const j = tables.jobs.find((x) => x.id === r.job_id); const c = tables.companies.find((x) => x.id === j?.company_id); return { type: 'job', label: j?.title ?? 'Removed job', state: j?.state, company: c?.name, description: String(j?.description ?? '').slice(0, 1500), deliverables: String(j?.deliverables ?? '').slice(0, 800) }; }
  const t = userById(r.target_user_id); const c = tables.companies.find((x) => x.id === r.target_company_id); return { type: 'user', label: c?.name ?? t?.meta.display_name ?? 'Removed user', role: t?.db.role, account_state: t?.db.state, company: c?.name };
}
function reportsRpc(name, b, u, res) {
  const nf = () => pgErr(res, 404, 'P0002', 'not_found'); const bad = (c, m, st = 400) => pgErr(res, st, c, m);
  if (name === 'list_my_reports') return send(res, 200, tables.reports.filter((r) => r.reporter_id === u.id).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).map((r) => ({ reference: r.reference, category: r.category, created_at: r.created_at, target: r.target_type === 'job' ? `Job: ${tables.jobs.find((j) => j.id === r.job_id)?.title}` : r.target_company_id ? `Company: ${tables.companies.find((c) => c.id === r.target_company_id)?.name}` : `User: ${userById(r.target_user_id)?.meta.display_name}`, status: r.state === 'open' ? 'received' : r.state === 'reviewing' ? 'in_review' : 'reviewed' })));
  if (name === 'report_job') {
    if (u.db.role !== 'freelancer') return bad('42501', 'only_freelancers_can_report', 403); const j = tables.jobs.find((x) => x.id === b.p_job_id);
    if (!j || !((j.state === 'open' && new Date(j.deadline_at) > new Date()) || tables.applications.some((a) => a.job_id === j.id && a.freelancer_id === u.id))) return nf();
    return createMockReport(u, res, { type: 'job', jobId: j.id, ctxType: 'job', ctxId: j.id, category: b.p_category, details: b.p_details });
  }
  if (name === 'report_company') {
    if (u.db.role !== 'freelancer') return bad('42501', 'only_freelancers_can_report', 403); const c = tables.companies.find((x) => x.id === b.p_company_id);
    const ok = c && (tables.jobs.some((j) => j.company_id === c.id && j.state === 'open' && new Date(j.deadline_at) > new Date()) || tables.applications.some((a) => a.freelancer_id === u.id && tables.jobs.find((j) => j.id === a.job_id)?.company_id === c.id) || tables.projects.some((p) => p.company_id === c.id && p.freelancer_id === u.id));
    if (!ok) return nf(); return createMockReport(u, res, { type: 'user', userId: c.owner_id, companyId: c.id, ctxType: 'company', ctxId: c.id, category: b.p_category, details: b.p_details });
  }
  if (name === 'report_applicant') {
    if (u.db.role !== 'company') return bad('42501', 'only_companies_can_report_applicants', 403); const a = tables.applications.find((x) => x.id === b.p_application_id);
    if (!a || !ownsJob(u, tables.jobs.find((j) => j.id === a.job_id))) return nf(); return createMockReport(u, res, { type: 'user', userId: a.freelancer_id, ctxType: 'application', ctxId: a.id, category: b.p_category, details: b.p_details });
  }
  if (name === 'report_project_party') {
    const p = projOf(b.p_project_id); if (!p || !wrMember(u, p)) return nf(); const co = tables.companies.find((c) => c.id === p.company_id);
    return createMockReport(u, res, { type: 'user', userId: u.id === p.freelancer_id ? co.owner_id : p.freelancer_id, companyId: u.id === p.freelancer_id ? co.id : null, ctxType: 'project', ctxId: p.id, category: b.p_category, details: b.p_details });
  }
  if (u.db.role !== 'admin') return nf(); // moderators only; everyone else cannot tell that a queue exists
  const hist = (r) => tables.report_actions.filter((a) => a.report_id === r.id).sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
  const act = (r, action, to, outcome, rationale) => { tables.report_actions.push({ report_id: r.id, moderator_id: u.id, action, from_state: r.state, to_state: to, outcome: outcome ?? null, rationale: rationale ?? null, created_at: rNow() }); };
  if (name === 'list_reports') {
    if (b.p_state && !['open', 'reviewing', 'actioned', 'dismissed'].includes(b.p_state)) return bad('22023', 'invalid_state');
    const all = tables.reports.filter((r) => !b.p_state || r.state === b.p_state).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))); const limit = Math.min(Math.max(b.p_limit ?? 25, 1), 100), off = Math.max(b.p_offset ?? 0, 0); const cnt = (s2) => tables.reports.filter((r) => r.state === s2).length;
    return send(res, 200, { counts: { open: cnt('open'), reviewing: cnt('reviewing'), actioned: cnt('actioned'), dismissed: cnt('dismissed') }, has_more: all.length > off + limit, items: all.slice(off, off + limit).map((r) => ({ id: r.id, reference: r.reference, state: r.state, category: r.category, created_at: r.created_at, target_type: r.target_type, target: reportTarget(r).label, has_details: !!r.details })) });
  }
  const r = tables.reports.find((x) => x.id === (b.p_id)); if (!r) return nf();
  if (name === 'get_report') {
    const rep = userById(r.reporter_id);
    return send(res, 200, { report: { id: r.id, reference: r.reference, state: r.state, category: r.category, details: r.details, created_at: r.created_at, reviewed_at: r.reviewed_at, context_type: r.context_type, target_type: r.target_type }, target: reportTarget(r), reporter: rep ? { role: rep.db.role, display_name: rep.meta.display_name } : null,
      other_reports_on_target: tables.reports.filter((o2) => o2.id !== r.id && o2.target_type === r.target_type && o2.job_id === r.job_id && o2.target_user_id === r.target_user_id).length,
      history: hist(r).map((a) => ({ action: a.action, from_state: a.from_state, to_state: a.to_state, outcome: a.outcome, rationale: a.rationale, at: a.created_at, moderator: userById(a.moderator_id)?.meta.display_name })), can: { start_review: r.state === 'open', dismiss: ['open', 'reviewing'].includes(r.state), action: r.state === 'reviewing', note: true } });
  }
  if (name === 'moderator_start_review') { if (r.state !== 'open') return bad('23514', 'invalid_transition'); act(r, 'review_started', 'reviewing'); r.state = 'reviewing'; return send(res, 204); }
  if (name === 'moderator_add_note') { const note = String(b.p_note ?? '').trim(); if (note.length < 5 || note.length > 1000) return bad('22023', 'note_required'); act(r, 'note', r.state, null, note); return send(res, 204); }
  if (name === 'moderator_resolve_report') {
    const why = String(b.p_rationale ?? '').trim(); if (!['dismissed', 'actioned'].includes(b.p_decision)) return bad('22023', 'invalid_decision'); if (why.length < 10 || why.length > 1000) return bad('22023', 'rationale_required');
    if ((b.p_decision === 'dismissed' && !['open', 'reviewing'].includes(r.state)) || (b.p_decision === 'actioned' && r.state !== 'reviewing')) return bad('23514', 'invalid_transition'); if (b.p_decision === 'actioned' && !R_OUTCOMES.includes(b.p_outcome)) return bad('22023', 'outcome_required');
    act(r, b.p_decision, b.p_decision, b.p_decision === 'actioned' ? b.p_outcome : 'no_violation_found', why); r.state = b.p_decision; r.reviewed_at = rNow(); return send(res, 204);
  }
  return pgErr(res, 404, 'PGRST202', 'function not found');
}

// ---- project workroom (mirrors migration 20; membership, role rules, transitions, read-only when closed) ------------------------
const WR_RPC = ['get_project_overview', 'update_project_dates', 'list_project_tasks', 'list_task_comments', 'add_task_comment', 'list_project_milestones', 'list_project_files', 'list_project_deliverables', 'list_project_activity', 'set_project_state', 'submit_deliverable', 'review_deliverable', 'get_deliverable_version', 'update_deliverable', 'list_project_messages', 'send_project_message', 'edit_project_message', 'delete_project_message'];
const WR_TABLES = ['project_tasks', 'project_milestones', 'project_files', 'deliverables'];
const mockNet = { failSends: 0 };
let wrClock = 0; const wrNow = () => new Date(Date.now() + (wrClock++)).toISOString();
const projOf = (id) => tables.projects.find((p) => p.id === id);
const wrIsCompany = (u, p) => !!p && u.db.role === 'company' && tables.companies.some((c) => c.id === p.company_id && c.owner_id === u.id);
const wrIsFreelancer = (u, p) => !!p && u.db.role === 'freelancer' && p.freelancer_id === u.id;
const wrMember = (u, p) => wrIsCompany(u, p) || wrIsFreelancer(u, p);
const wrOpen = (p) => !['completed', 'cancelled'].includes(p.state);
const wrName = (p, uid) => { const c = tables.companies.find((x) => x.id === p.company_id); return c?.owner_id === uid ? c.name : userById(uid)?.meta.display_name ?? 'Member'; };
const wrParticipantUser = (p, uid) => p.freelancer_id === uid || tables.companies.some((c) => c.id === p.company_id && c.owner_id === uid);
const wrEntity = (a) => (a.startsWith('task_') ? 'task' : a.startsWith('milestone_') ? 'milestone' : a === 'file_uploaded' ? 'file' : a.startsWith('deliverable_') || a === 'revision_requested' ? 'deliverable' : 'project');
function wrLog(p, uid, action, summary) { tables.project_activity.push({ project_id: p.id, actor_id: uid, action, entity_type: wrEntity(action), entity_id: null, summary: summary.slice(0, 200), created_at: wrNow() }); }
const TASK_TRANS = { todo: ['in_progress'], in_progress: ['todo', 'in_review'], in_review: ['in_progress', 'done'], done: ['in_progress'] };
const MS_TRANS = { not_started: ['in_progress'], in_progress: ['submitted'], submitted: ['approved', 'revision_requested'], approved: [], revision_requested: ['in_progress', 'submitted'] };
const PROJ_TRANS = { setup: ['active', 'cancelled'], active: ['in_review', 'completed', 'cancelled'], in_review: ['active', 'revision_requested', 'completed', 'cancelled'], revision_requested: ['active', 'in_review', 'cancelled'] };
const FILE_MIMES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'];
const today = () => new Date().toISOString().slice(0, 10);
const shiftDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const LINK_HOSTS = ['figma.com', 'github.com', 'gitlab.com', 'drive.google.com', 'docs.google.com', 'dropbox.com', 'youtube.com', 'youtu.be', 'vimeo.com', 'loom.com', 'behance.net', 'dribbble.com', 'notion.so', 'canva.com'];
const linkAllowed = (u) => { const m = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)*)(?:[\/?#]|$)/i.exec(String(u ?? '')); return !!m && String(u).length <= 500 && LINK_HOSTS.some((h) => m[1].toLowerCase() === h || m[1].toLowerCase().endsWith('.' + h)); };
function delivJson(p, d, mss, tasks) {
  return {
    id: d.id, title: d.title, description: d.description ?? null, acceptance_criteria: d.acceptance_criteria ?? null, expected_format: d.expected_format ?? null, due_date: d.due_date ?? null, state: d.state, current_version_no: d.current_version_no, approved_version_id: tables.deliverable_reviews.find((r) => r.decision === 'approved' && tables.deliverable_versions.some((v) => v.id === r.version_id && v.deliverable_id === d.id))?.version_id ?? null, created_at: d.created_at,
    milestone: (() => { const m = mss.find((x) => x.id === d.milestone_id); return m ? { id: m.id, title: m.title } : null; })(), task: (() => { const t = tasks.find((x) => x.id === d.task_id); return t ? { id: t.id, title: t.title } : null; })(),
    versions: tables.deliverable_versions.filter((v) => v.deliverable_id === d.id).sort((x, y) => x.version_no - y.version_no).map((v) => { const f = tables.project_files.find((x) => x.id === v.file_id); const r = tables.deliverable_reviews.find((x) => x.version_id === v.id);
      return { id: v.id, version_no: v.version_no, kind: v.kind, external_url: v.external_url ?? null, note: v.note ?? null, submitted_at: v.submitted_at, submitter: wrName(p, v.submitter_id), is_current: v.version_no === d.current_version_no, is_approved: r?.decision === 'approved',
        file: f ? { id: f.id, name: f.original_name, ref: f.storage_path, bucket: f.storage_bucket, size_bytes: f.size_bytes, mime_type: f.mime_type } : null, review: r ? { decision: r.decision, feedback: r.feedback ?? null, at: r.created_at, reviewer: wrName(p, r.reviewer_id) } : null }; }),
    changes: tables.deliverable_changes.filter((c) => c.deliverable_id === d.id).map((c) => ({ at: c.created_at, by: wrName(p, c.actor_id), reason: c.reason, before: c.before, after: c.after })),
  };
}
function workroomRpc(name, b, u, res) {
  const nf = () => pgErr(res, 404, 'P0002', 'not_found'); const bad = (code, msg, st = 400) => pgErr(res, st, code, msg);
  const pid = b.p_project ?? b.p_project_id; let p = pid ? projOf(pid) : null;
  if (name === 'list_task_comments' || name === 'add_task_comment') { const t = tables.project_tasks.find((x) => x.id === b.p_task); p = t ? projOf(t.project_id) : null; }
  if (name === 'edit_project_message' || name === 'delete_project_message') { const m = tables.project_messages.find((x) => x.id === b.p_id); p = m ? projOf(m.project_id) : null; }
  if (name === 'update_deliverable') { const d = tables.deliverables.find((x) => x.id === b.p_id); p = d ? projOf(d.project_id) : null; }
  if (name === 'submit_deliverable') { const d = tables.deliverables.find((x) => x.id === b.p_deliverable_id); p = d ? projOf(d.project_id) : null; }
  if (name === 'review_deliverable' || name === 'get_deliverable_version') { const v = tables.deliverable_versions.find((x) => x.id === b.p_version_id); const d = v && tables.deliverables.find((x) => x.id === v.deliverable_id); p = d ? projOf(d.project_id) : null; }
  if (!p || !wrMember(u, p)) return nf();
  const company = wrIsCompany(u, p); const open = wrOpen(p);
  const tasks = tables.project_tasks.filter((t) => t.project_id === p.id); const mss = tables.project_milestones.filter((m) => m.project_id === p.id); const dels = tables.deliverables.filter((d) => d.project_id === p.id);
  if (name === 'get_project_overview') {
    const openT = tasks.filter((t) => t.status !== 'done'); const wait = dels.filter((d) => d.state === 'submitted').length; const co = tables.companies.find((c) => c.id === p.company_id);
    const next = !open ? 'none' : company && p.state === 'setup' ? 'activate' : company && wait > 0 ? 'review_deliverables' : company && tasks.length === 0 ? 'add_tasks' : company ? 'follow_progress' : p.state === 'setup' ? 'wait_for_start' : p.state === 'revision_requested' ? 'submit_changes' : p.state === 'in_review' || wait > 0 ? 'wait_for_review' : openT.length > 0 ? 'work_on_tasks' : 'submit_deliverable';
    const acts = tables.project_activity.filter((a) => a.project_id === p.id).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).slice(0, 8);
    return send(res, 200, {
      project: { id: p.id, title: p.title, state: p.state, start_date: p.start_date ?? null, due_date: p.due_date ?? null, created_at: p.created_at, completed_at: null, cancelled_at: null, cancel_reason: p.cancel_reason ?? null, application_id: p.application_id, job_id: p.job_id },
      scope: p.scope_snapshot, parties: { company: { name: co.name, user_id: co.owner_id }, freelancer: { name: p.scope_snapshot.freelancer_name, user_id: p.freelancer_id } },
      viewer: { role: company ? 'company' : 'freelancer', writable: open, can_manage: company && open, next_states: company ? PROJ_TRANS[p.state] ?? [] : [] },
      progress: { tasks_total: tasks.length, open_tasks: openT.length, overdue_tasks: openT.filter((t) => t.due_date && t.due_date < today()).length, milestones_total: mss.length, milestones_due_soon: mss.filter((m) => m.status !== 'approved' && m.due_date && m.due_date >= today() && m.due_date <= shiftDays(7)).length, milestones_overdue: mss.filter((m) => m.status !== 'approved' && m.due_date && m.due_date < today()).length, deliverables_waiting: wait },
      next_action: next, recent_activity: acts.map((a) => ({ action: a.action, summary: a.summary, at: a.created_at, actor: a.actor_id ? wrName(p, a.actor_id) : null })),
    });
  }
  if (name === 'set_project_state') {
    if (!company) return nf(); if (!(PROJ_TRANS[p.state] ?? []).includes(b.p_to)) return bad('23514', `invalid project transition ${p.state} -> ${b.p_to}`);
    wrLog(p, u.id, 'project_state_changed', `Project moved from ${p.state} to ${b.p_to}`); p.state = b.p_to; if (['completed', 'cancelled'].includes(b.p_to)) mockNotify(p.freelancer_id, b.p_to === 'completed' ? 'project_completed' : 'project_cancelled', `Project ${b.p_to}`, `The project "${p.title}" is now ${b.p_to}`, `/projects/${p.id}`, 'project', p.id, `project_state:${p.id}:${b.p_to}`); if (b.p_to === 'cancelled') p.cancel_reason = (b.p_reason ?? '').slice(0, 500) || null; return send(res, 204);
  }
  if (name === 'update_project_dates') {
    if (!company) return nf(); if (!open) return bad('23514', 'project_closed'); if (b.p_start && b.p_due && b.p_due < b.p_start) return bad('23514', 'check constraint');
    p.start_date = b.p_start ?? null; p.due_date = b.p_due ?? null; wrLog(p, u.id, 'project_dates_changed', `Project dates: start ${b.p_start ?? 'not set'}, due ${b.p_due ?? 'not set'}`); return send(res, 204);
  }
  if (name === 'list_project_tasks') {
    const order = { in_progress: 0, todo: 1, in_review: 2, done: 3 };
    return send(res, 200, [...tasks].sort((x, y) => order[x.status] - order[y.status] || String(x.due_date ?? '9').localeCompare(String(y.due_date ?? '9')) || String(x.created_at).localeCompare(String(y.created_at))).map((t) => ({
      id: t.id, title: t.title, description: t.description ?? null, status: t.status, priority: t.priority, due_date: t.due_date ?? null, overdue: t.status !== 'done' && !!t.due_date && t.due_date < today(),
      assignee: t.assignee_id ? { id: t.assignee_id, name: wrName(p, t.assignee_id), is_me: t.assignee_id === u.id } : null,
      milestone: (() => { const m = mss.find((x) => x.id === t.milestone_id); return m ? { id: m.id, title: m.title } : null; })(),
      comment_count: tables.project_messages.filter((c) => c.task_id === t.id).length, file_count: tables.project_files.filter((f) => f.task_id === t.id && !f.deleted_at).length, created_at: t.created_at })));
  }
  if (name === 'send_project_message') {
    const body = String(b.p_body ?? '').trim(); if (!open) return bad('23514', 'project_closed'); if (body.length < 1 || body.length > 2000) return bad('22023', 'invalid_message');
    if (b.p_client_id) { const prior = tables.project_messages.find((m) => m.author_id === u.id && m.client_id === b.p_client_id); if (prior) return send(res, 200, prior.id); }
    if ((b.p_task && !tasks.some((t) => t.id === b.p_task)) || (b.p_deliverable && !dels.some((d) => d.id === b.p_deliverable))) return nf();
    if (mockNet.failSends > 0) { mockNet.failSends--; return pgErr(res, 503, 'PGRST000', 'simulated outage'); }
    const row = { id: randomUUID(), project_id: p.id, task_id: b.p_task ?? null, deliverable_id: b.p_deliverable ?? null, author_id: u.id, body, client_id: b.p_client_id ?? null, created_at: wrNow(), edited_at: null, deleted_at: null };
    tables.project_messages.push(row);
    { const cowner = tables.companies.find((c) => c.id === p.company_id)?.owner_id; const other = u.id === p.freelancer_id ? cowner : p.freelancer_id; mockNotify(other, 'project_message', 'New project message', 'There is a new message in a project you are part of', `/projects/${p.id}/discussion`, 'project', p.id, `project_message:${p.id}:${other}:${Math.floor(Date.now() / 600000)}`); }
    return send(res, 200, row.id);
  }
  if (name === 'edit_project_message' || name === 'delete_project_message') {
    const m = tables.project_messages.find((x) => x.id === b.p_id); if (m.author_id !== u.id || m.deleted_at) return nf(); if (!open) return bad('23514', 'project_closed');
    if (name === 'delete_project_message') { m.body = '[deleted]'; m.deleted_at = wrNow(); return send(res, 204); }
    const body = String(b.p_body ?? '').trim(); if (body.length < 1 || body.length > 2000) return bad('22023', 'invalid_message'); if (body !== m.body) { m.body = body; m.edited_at = wrNow(); } return send(res, 204);
  }
  if (name === 'list_project_messages') {
    const limit = Math.min(Math.max(b.p_limit ?? 30, 1), 50);
    const all = tables.project_messages.filter((m) => m.project_id === p.id && (!b.p_task || m.task_id === b.p_task) && (!b.p_deliverable || m.deliverable_id === b.p_deliverable) && (!b.p_before_at || m.created_at < b.p_before_at || (m.created_at === b.p_before_at && m.id < (b.p_before_id ?? '')))).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)) || String(y.id).localeCompare(String(x.id)));
    return send(res, 200, { has_more: all.length > limit, items: all.slice(0, limit).map((m) => ({ id: m.id, at: m.created_at, edited_at: m.edited_at ?? null, deleted: !!m.deleted_at, body: m.deleted_at ? null : m.body, author: wrName(p, m.author_id), is_me: m.author_id === u.id,
      task: (() => { const t = tasks.find((x) => x.id === m.task_id); return t ? { id: t.id, title: t.title } : null; })(), deliverable: (() => { const d = dels.find((x) => x.id === m.deliverable_id); return d ? { id: d.id, title: d.title } : null; })() })) });
  }  if (name === 'list_task_comments') return send(res, 200, tables.project_messages.filter((c) => c.task_id === b.p_task).map((c) => ({ id: c.id, body: c.body, at: c.created_at, author: wrName(p, c.author_id), is_me: c.author_id === u.id })));
  if (name === 'add_task_comment') {
    const body = String(b.p_body ?? '').trim(); if (!open) return bad('23514', 'project_closed'); if (body.length < 1 || body.length > 2000) return bad('22023', 'invalid_comment');
    const row = { id: randomUUID(), project_id: p.id, task_id: b.p_task, author_id: u.id, body, created_at: wrNow() }; tables.project_messages.push(row); return send(res, 200, row.id);
  }
  if (name === 'list_project_milestones') return send(res, 200, [...mss].sort((x, y) => (x.sort_order ?? 0) - (y.sort_order ?? 0) || String(x.due_date ?? '9').localeCompare(String(y.due_date ?? '9'))).map((m) => ({
    id: m.id, title: m.title, expected_output: m.expected_output ?? null, due_date: m.due_date ?? null, status: m.status, overdue: m.status !== 'approved' && !!m.due_date && m.due_date < today(), amount_paise: m.amount_paise ?? null, terms_note: m.terms_note ?? null,
    tasks_total: tasks.filter((t) => t.milestone_id === m.id).length, tasks_done: tasks.filter((t) => t.milestone_id === m.id && t.status === 'done').length })));
  if (name === 'list_project_files') return send(res, 200, tables.project_files.filter((f) => f.project_id === p.id && !f.deleted_at).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))).map((f) => ({
    id: f.id, name: f.original_name, mime_type: f.mime_type, size_bytes: f.size_bytes, bucket: f.storage_bucket, ref: f.storage_path, version_label: f.version_label ?? null, uploaded_at: f.created_at,
    uploader: { name: wrName(p, f.uploader_id), is_me: f.uploader_id === u.id }, task: (() => { const t = tasks.find((x) => x.id === f.task_id); return t ? { id: t.id, title: t.title } : null; })(),
    milestone: (() => { const m = mss.find((x) => x.id === f.milestone_id); return m ? { id: m.id, title: m.title } : null; })(), in_deliverable: tables.deliverable_versions.some((v) => v.file_id === f.id), can_remove: open && f.uploader_id === u.id && !tables.deliverable_versions.some((v) => v.file_id === f.id) })));
  if (name === 'list_project_deliverables') return send(res, 200, dels.map((d) => delivJson(p, d, mss, tasks)));
  if (name === 'get_deliverable_version') {
    const v = tables.deliverable_versions.find((x) => x.id === b.p_version_id); const d = tables.deliverables.find((x) => x.id === v.deliverable_id); const full = delivJson(p, d, mss, tasks); const vv = full.versions.find((x) => x.id === v.id);
    return send(res, 200, { deliverable: { id: d.id, title: d.title, state: d.state, project_id: p.id, acceptance_criteria: d.acceptance_criteria ?? null, expected_format: d.expected_format ?? null }, version: vv, can_review: company && open && d.state === 'submitted' && v.version_no === d.current_version_no });
  }
  if (name === 'update_deliverable') {
    const d = tables.deliverables.find((x) => x.id === b.p_id); if (!company) return nf(); if (!open) return bad('23514', 'project_closed'); if (d.state === 'approved') return bad('23514', 'deliverable_approved');
    if (!String(b.p_title ?? '').trim()) return bad('22023', 'invalid_title');
    if ((b.p_milestone && !mss.some((m) => m.id === b.p_milestone)) || (b.p_task && !tasks.some((t) => t.id === b.p_task))) return bad('23514', 'link belongs to another project');
    const nz = (x) => (String(x ?? '').trim() || null); const before = { title: d.title, description: d.description ?? null, acceptance_criteria: d.acceptance_criteria ?? null, expected_format: d.expected_format ?? null, due_date: d.due_date ?? null, milestone_id: d.milestone_id ?? null, task_id: d.task_id ?? null };
    const after = { title: String(b.p_title).trim(), description: nz(b.p_description), acceptance_criteria: nz(b.p_acceptance), expected_format: nz(b.p_expected_format), due_date: b.p_due ?? null, milestone_id: b.p_milestone ?? null, task_id: b.p_task ?? null };
    if (JSON.stringify(before) === JSON.stringify(after)) return send(res, 204); if (String(b.p_reason ?? '').trim().length < 5) return bad('22023', 'reason_required');
    Object.assign(d, after); tables.deliverable_changes.push({ deliverable_id: d.id, actor_id: u.id, reason: String(b.p_reason).trim(), before, after, created_at: wrNow() }); wrLog(p, u.id, 'deliverable_changed', `Deliverable changed: ${after.title}`); return send(res, 204);
  }  if (name === 'list_project_activity') {
    const all = tables.project_activity.filter((a) => a.project_id === p.id).sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))); const limit = Math.min(Math.max(b.p_limit ?? 50, 1), 100), off = Math.max(b.p_offset ?? 0, 0);
    return send(res, 200, { has_more: all.length > off + limit, items: all.slice(off, off + limit).map((a) => ({ action: a.action, summary: a.summary, at: a.created_at, actor: a.actor_id ? wrName(p, a.actor_id) : null })) });
  }
  if (name === 'submit_deliverable') {
    if (!wrIsFreelancer(u, p)) return nf(); if (!open) return bad('23514', 'project_closed'); const d = tables.deliverables.find((x) => x.id === b.p_deliverable_id);
    if (!['awaiting_submission', 'changes_requested'].includes(d.state)) return bad('23514', 'not_accepting_submissions');
    if (b.p_kind === 'file' && !tables.project_files.some((f) => f.id === b.p_file_id && f.project_id === p.id && f.uploader_id === u.id && !f.deleted_at && f.storage_bucket === 'deliverables')) return bad('23514', 'invalid_file');
    if (b.p_kind === 'file' && tables.deliverable_versions.some((x) => x.file_id === b.p_file_id)) return bad('23514', 'file_already_submitted');
    if (b.p_kind === 'link' && !linkAllowed(b.p_external_url)) return bad('23514', 'link_not_allowed');
    const v = { id: randomUUID(), deliverable_id: d.id, version_no: d.current_version_no + 1, submitter_id: u.id, kind: b.p_kind, file_id: b.p_kind === 'file' ? b.p_file_id : null, external_url: b.p_kind === 'link' ? b.p_external_url : null, note: (b.p_note ?? '').trim() || null, submitted_at: wrNow() };
    tables.deliverable_versions.push(v); d.state = 'submitted'; d.current_version_no = v.version_no; if (['active', 'revision_requested'].includes(p.state)) { wrLog(p, u.id, 'project_state_changed', `Project moved from ${p.state} to in_review`); p.state = 'in_review'; }
    mockNotify(tables.companies.find((c) => c.id === p.company_id)?.owner_id, 'deliverable_submitted', 'Deliverable submitted', `Version ${v.version_no} of "${d.title}" is ready for review`, `/projects/${p.id}/deliverables`, 'deliverable', d.id, `deliverable_submitted:${v.id}`);
    wrLog(p, u.id, 'deliverable_submitted', `Version ${v.version_no} submitted for "${d.title}"`); return send(res, 200, v.id);
  }
  if (name === 'review_deliverable') {
    if (!company) return nf(); if (!open) return bad('23514', 'project_closed'); const v = tables.deliverable_versions.find((x) => x.id === b.p_version_id); const d = tables.deliverables.find((x) => x.id === v.deliverable_id);
    if (d.state !== 'submitted' || v.version_no !== d.current_version_no) return bad('23514', 'stale_version'); if (b.p_decision === 'changes_requested' && String(b.p_feedback ?? '').trim().length < 10) return bad('23514', 'check constraint');
    tables.deliverable_reviews.push({ version_id: v.id, reviewer_id: u.id, decision: b.p_decision, feedback: (b.p_feedback ?? '').trim() || null, created_at: wrNow() }); d.state = b.p_decision === 'approved' ? 'approved' : 'changes_requested';
    if (b.p_decision === 'changes_requested' && ['active', 'in_review'].includes(p.state)) { wrLog(p, u.id, 'project_state_changed', `Project moved from ${p.state} to revision_requested`); p.state = 'revision_requested'; }
    mockNotify(p.freelancer_id, b.p_decision === 'approved' ? 'deliverable_approved' : 'revision_requested', b.p_decision === 'approved' ? 'Deliverable approved' : 'Changes requested', `"${d.title}" version ${v.version_no} was reviewed`, `/projects/${p.id}/deliverables`, 'deliverable', d.id, `deliverable_review:${v.id}`);
    wrLog(p, u.id, b.p_decision === 'approved' ? 'deliverable_approved' : 'revision_requested', b.p_decision === 'approved' ? `Version ${v.version_no} approved` : `Changes requested on version ${v.version_no}`); return send(res, 200, randomUUID());
  }
  return pgErr(res, 404, 'PGRST202', 'function not found');
}

async function workroomRest(req, res, url, u, table, reply, wantsRows) {
  const denied = (m = 'new row violates row-level security policy') => pgErr(res, 403, '42501', m); const closed = () => pgErr(res, 400, '23514', 'project is closed and read-only');
  const idq = (url.searchParams.get('id') ?? '').replace('eq.', '');
  if (req.method === 'GET' || req.method === 'HEAD') return reply([]); // lists go through the list_project_* functions
  const b = req.method === 'DELETE' ? {} : await readBody(req);
  if (req.method === 'POST') {
    const p = projOf(b.project_id); if (!p || !wrMember(u, p)) return denied(); if (!wrOpen(p)) return closed();
    const company = wrIsCompany(u, p); const crossMs = (id) => id && !tables.project_milestones.some((m) => m.id === id && m.project_id === p.id); const crossTask = (id) => id && !tables.project_tasks.some((t) => t.id === id && t.project_id === p.id);
    if (table === 'project_files') {
      if (b.uploader_id !== u.id) return denied(); if (/[\x00-\x1f\x7f\\\/]/.test(b.original_name ?? '')) return pgErr(res, 400, '23514', 'project_files_safe_name'); if (!FILE_MIMES.includes(b.mime_type) || !(b.size_bytes >= 1 && b.size_bytes <= 26214400)) return pgErr(res, 400, '23514', 'check violation');
      if (crossMs(b.milestone_id) || crossTask(b.task_id)) return pgErr(res, 400, '23514', 'file link belongs to another project');
      const row = { ...b, id: randomUUID(), deleted_at: null, created_at: wrNow() }; tables.project_files.push(row); wrLog(p, u.id, 'file_uploaded', 'A file was uploaded'); return wantsRows ? reply([row], 201) : send(res, 201);
    }
    if (!company || b.created_by !== u.id) return denied();
    if (table === 'project_milestones') {
      if (!String(b.title ?? '').trim()) return pgErr(res, 400, '23514', 'check violation'); if (b.amount_paise != null && !(b.amount_paise > 0)) return pgErr(res, 400, '23514', 'check violation');
      const row = { ...b, id: randomUUID(), status: 'not_started', sort_order: b.sort_order ?? 0, created_at: wrNow() }; tables.project_milestones.push(row); wrLog(p, u.id, 'milestone_created', `Milestone created: ${row.title}`); return send(res, 201);
    }
    if (table === 'project_tasks') {
      if (!String(b.title ?? '').trim()) return pgErr(res, 400, '23514', 'check violation'); if (crossMs(b.milestone_id)) return pgErr(res, 400, '23514', 'milestone belongs to another project');
      if (b.assignee_id && !wrParticipantUser(p, b.assignee_id)) return pgErr(res, 400, '23514', 'assignee must be a project participant');
      const row = { ...b, id: randomUUID(), status: 'todo', priority: b.priority ?? 'normal', created_at: wrNow() }; tables.project_tasks.push(row); wrLog(p, u.id, 'task_created', `Task created: ${row.title}`); if (row.assignee_id && row.assignee_id !== u.id) mockNotify(row.assignee_id, 'task_assigned', 'Task assigned', `You were assigned "${row.title}"`, `/projects/${p.id}/tasks`, 'task', row.id, `task_assigned:${row.id}:${row.assignee_id}`); return send(res, 201);
    }
    if (table === 'deliverables') { if (!String(b.title ?? '').trim()) return pgErr(res, 400, '23514', 'check violation'); tables.deliverables.push({ ...b, id: randomUUID(), state: 'awaiting_submission', current_version_no: 0, created_at: wrNow() }); return send(res, 201); }
  }
  const list = tables[table]; const row = list.find((x) => x.id === idq); const p = row ? projOf(row.project_id) : null;
  if (!row || !p || !wrMember(u, p)) return req.method === 'DELETE' ? send(res, 204) : send(res, 204); // RLS: no visible row, nothing changes
  const company = wrIsCompany(u, p); if (!wrOpen(p)) return closed();
  if (table === 'project_files' && req.method === 'PATCH') { if (row.uploader_id !== u.id) return send(res, 204); if (tables.deliverable_versions.some((v) => v.file_id === row.id)) return pgErr(res, 409, '23503', 'file is referenced by a deliverable and cannot be removed'); row.deleted_at = b.deleted_at ?? null; return send(res, 204); }
  if (table === 'project_tasks') {
    if (req.method === 'DELETE') { if (!company) return send(res, 204); tables.project_tasks = tables.project_tasks.filter((x) => x.id !== row.id); return send(res, 204); }
    if (b.milestone_id && !tables.project_milestones.some((m) => m.id === b.milestone_id && m.project_id === p.id)) return pgErr(res, 400, '23514', 'milestone belongs to another project');
    if (b.assignee_id && !wrParticipantUser(p, b.assignee_id)) return pgErr(res, 400, '23514', 'assignee must be a project participant');
    if (b.status && b.status !== row.status && !(TASK_TRANS[row.status] ?? []).includes(b.status)) return pgErr(res, 400, '23514', `invalid task transition ${row.status} -> ${b.status}`);
    if (!company) { const other = Object.keys(b).filter((k) => k !== 'status'); if (row.assignee_id !== u.id || other.length) return pgErr(res, 403, '42501', 'freelancers can only change the status of their assigned tasks'); }
    if (b.status && b.status !== row.status) { wrLog(p, u.id, 'task_status_changed', `Task "${row.title}" moved from ${row.status} to ${b.status}`); if (b.status === 'done') wrLog(p, u.id, 'task_completed', `Task completed: ${row.title}`); }
    if ('assignee_id' in b && (b.assignee_id ?? null) !== (row.assignee_id ?? null)) wrLog(p, u.id, 'task_reassigned', `Task "${row.title}" was reassigned`);
    if ('due_date' in b && (b.due_date ?? null) !== (row.due_date ?? null)) wrLog(p, u.id, 'task_due_changed', `Task "${row.title}" due date is now ${b.due_date ?? 'not set'}`);
    Object.assign(row, b); return send(res, 204);
  }
  if (table === 'project_milestones') {
    if (req.method === 'DELETE') { if (!company) return send(res, 204); tables.project_milestones = tables.project_milestones.filter((x) => x.id !== row.id); tables.project_tasks.forEach((t) => { if (t.milestone_id === row.id) t.milestone_id = null; }); return send(res, 204); }
    const terms = ['title', 'expected_output', 'due_date', 'amount_paise', 'terms_note'].some((k) => k in b && (b[k] ?? null) !== (row[k] ?? null));
    if (!company && (terms || ['approved', 'revision_requested'].includes(b.status))) return pgErr(res, 403, '42501', 'freelancers may only move a milestone to in progress or submitted');
    if (b.status && b.status !== row.status && !(MS_TRANS[row.status] ?? []).includes(b.status)) return pgErr(res, 400, '23514', `invalid milestone transition ${row.status} -> ${b.status}`);
    if (company && row.status === 'approved' && terms) return pgErr(res, 400, '23514', 'an approved milestone is final');
    if (b.status && b.status !== row.status) wrLog(p, u.id, 'milestone_changed', `Milestone "${row.title}" is now ${b.status}`);
    Object.assign(row, b); return send(res, 204);
  }
  return denied('permission denied');
}

// ---- storage (private CV bucket) ---------------------------------------------------------------------------------
async function storage(req, res, url, u) {
  // portfolio-private: supabase-js remove() is DELETE /object/<bucket> with {prefixes:[...]} (owner folder only)
  if (req.method === 'DELETE' && url.pathname === '/storage/v1/object/portfolio-private') {
    if (!u) return send(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'invalid jwt' });
    const b = await readBody(req); const removed = [];
    for (const p of b.prefixes ?? []) if (p.startsWith(`${u.id}/`) && pfiles.delete(p)) removed.push({ name: p });
    return send(res, 200, removed);
  }
  const m =/^\/storage\/v1\/object\/(?:(sign|public)\/)?([a-z-]+)\/(.+)$/.exec(url.pathname);
  if (!m) return send(res, 404, {});
  const [, kind, bucket, path] = m;
  if (kind === 'public' && bucket !== 'company-logos') return send(res, 400, { statusCode: '400', error: 'Bucket not found', message: 'Bucket not found' }); // private buckets have no public URLs
  const sign = kind === 'sign' ? 'sign' : undefined;
  if (bucket === 'company-logos') { // public bucket: writes only for the owner of the company in the first path segment
    if (req.method === 'GET') { const f = logos.get(path); if (!f) return send(res, 404, {}); res.writeHead(200, { 'content-type': f.type }); return res.end(f.bytes); }
    if (!u) return send(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'invalid jwt' });
    const owner = tables.companies.find((c) => c.id === path.split('/')[0] && c.owner_id === u.id);
    if (req.method !== 'POST' || !owner) return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
    const type = (req.headers['content-type'] ?? '').split(';')[0];
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: 'mime type not supported' });
    const bytes = await readRaw(req); if (bytes.length > 1048576) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
    logos.set(path, { bytes, type }); return send(res, 200, { Key: `company-logos/${path}`, Id: randomUUID() });
  }
  if (bucket === 'portfolio-private') { // private bucket: register-then-upload, owner reads via short-lived signed links
    if (req.method === 'GET' && sign) {
      const f = pfiles.get(path); if (!f || f.token !== url.searchParams.get('token')) return send(res, 400, { statusCode: '400', error: 'InvalidSignature', message: 'invalid or expired token' });
      res.writeHead(200, { 'content-type': f.type }); return res.end(f.bytes);
    }
    if (!u) return send(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'invalid jwt' });
    const own = path.startsWith(`${u.id}/`) || companyCanReadMedia(u, path);
    if (req.method === 'POST' && sign) {
      const f = pfiles.get(path); if (!own || !f) return send(res, 404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      f.token = randomUUID(); return send(res, 200, { signedURL: `/object/sign/portfolio-private/${path}?token=${f.token}` });
    }
    if (req.method === 'POST') {
      const registered = tables.portfolio_media.some((m2) => m2.storage_path === path && m2.freelancer_id === u.id);
      if (!own || !registered) return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      if (storageFail > 0) { storageFail--; return send(res, 500, { statusCode: '500', error: 'Internal', message: 'simulated storage failure' }); }
      const type = (req.headers['content-type'] ?? '').split(';')[0];
      if (!['image/png', 'image/jpeg', 'image/webp', 'application/pdf'].includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: 'mime type not supported' });
      if (pfiles.has(path)) return send(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      const bytes = await readRaw(req); if (bytes.length > 10485760) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'too large' });
      pfiles.set(path, { bytes, type, owner: u.id, token: null }); return send(res, 200, { Key: `portfolio-private/${path}`, Id: randomUUID() });
    }
    return send(res, 405, {});
  }
  if (bucket === 'project-files' || bucket === 'deliverables') { // private; register-before-upload; members only
    const key = `${bucket}/${path}`;
    if (req.method === 'GET' && sign) { const f = pfiles.get(key); if (!f || f.token !== url.searchParams.get('token')) return send(res, 400, { statusCode: '400', error: 'InvalidSignature', message: 'invalid or expired token' }); res.writeHead(200, { 'content-type': f.type }); return res.end(f.bytes); }
    if (!u) return send(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'invalid jwt' });
    const frow = tables.project_files.find((x) => x.storage_path === path && x.storage_bucket === bucket && !x.deleted_at); const pr = frow && projOf(frow.project_id); const member = !!pr && wrMember(u, pr);
    if (req.method === 'POST' && sign) { const f = pfiles.get(key); if (!member || !f) return send(res, 404, { statusCode: '404', error: 'not_found', message: 'Object not found' }); f.token = randomUUID(); return send(res, 200, { signedURL: `/object/sign/${bucket}/${path}?token=${f.token}` }); }
    if (req.method === 'POST') {
      if (!frow || frow.uploader_id !== u.id || !member || !wrOpen(pr)) return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      if (storageFail > 0) { storageFail--; return send(res, 500, { statusCode: '500', error: 'Internal', message: 'simulated storage failure' }); }
      const type = (req.headers['content-type'] ?? '').split(';')[0]; if (!FILE_MIMES.includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: 'mime type not supported' });
      if (pfiles.has(key)) return send(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      const bytes = await readRaw(req); if (bytes.length > 26214400) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'too large' });
      pfiles.set(key, { bytes, type, owner: u.id, token: null }); return send(res, 200, { Key: key, Id: randomUUID() });
    }
    return send(res, 405, {});
  }
  if (bucket !== 'cvs') return send(res, 404, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
  if (req.method === 'GET' && sign) { // download through a signed URL
    const f = files.get(path); if (!f || f.token !== url.searchParams.get('token')) return send(res, 400, { statusCode: '400', error: 'InvalidSignature', message: 'invalid or expired token' });
    res.writeHead(200, { 'content-type': f.type }); return res.end(f.bytes);
  }
  if (!u) return send(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'invalid jwt' });
  const ownsPath = path.startsWith(`${u.id}/`) || (req.method === 'POST' && sign && companyCanReadCv(u, path));
  if (req.method === 'POST' && sign) {
    const f = files.get(path); if (!ownsPath || !f) return send(res, 404, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    f.token = randomUUID(); return send(res, 200, { signedURL: `/object/sign/cvs/${path}?token=${f.token}` });
  }
  if (req.method === 'POST') {
    const registered = tables.cv_versions.some((c) => c.storage_path === path && c.freelancer_id === u.id);
    if (!ownsPath || !registered) return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
    if (storageFail > 0) { storageFail--; return send(res, 500, { statusCode: '500', error: 'Internal', message: 'simulated storage failure' }); }
    const type = (req.headers['content-type'] ?? '').split(';')[0];
    if (!MIME.includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: 'mime type not supported' });
    if (files.has(path)) return send(res, 409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
    const bytes = await readRaw(req); if (bytes.length > 5242880) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
    files.set(path, { bytes, type, owner: u.id, token: null });
    return send(res, 200, { Key: `cvs/${path}`, Id: randomUUID() });
  }
  return send(res, 405, {});
}

// ---- DEMO DATA (hackathon demo only; every person, company, number and file is FICTIONAL) --------------------------------------
// Builds the people, companies and jobs directly; scripts/dev/demo-seed.mjs then drives the real RPCs (apply, status changes, hire,
// workroom) over HTTP so history, snapshots, activity and notifications are created by the same code paths the app uses.
// Phone numbers are +91000000xxxx, GSTINs use the invalid state code 99, e-mails use the reserved example.test domain, PAN states
// are "demo_verified" (is_demo) and the company is "Demo verified (demo only)". No reviews, payments or real documents exist.
// DEMO_PASSWORD is set through configureEngine() (see top of file).

/** A tiny valid one-page PDF whose text says it is synthetic (used as demo CVs and the demo brief). */
function demoPdf(lines) {
  const esc = (s) => String(s).replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '-');
  const stream = ['BT /F1 14 Tf 56 760 Td 18 TL', ...lines.map((l) => `(${esc(l)}) Tj T*`), 'ET'].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (ch) => ch.charCodeAt(0) & 255); // ASCII-only content (non-ASCII is replaced above)
}

function buildDemoBase() {
  reset();
  settings.min_freelancer_age = 18; settings.environment = 'development'; panMode = 'sandbox'; gstMode = 'sandbox';
  const day = 86400000; const iso = (d) => new Date(Date.now() + d * day).toISOString();
  const skill = (n) => { const s = tables.skills.find((x) => x.name === n); if (!s) throw new Error(`demo skill missing: ${n}`); return s.id; };
  const mkUser = (email, name, type) => { const u = { id: randomUUID(), email, password: DEMO_PASSWORD, meta: { account_type: type, display_name: name }, confirmed: true, db: { role: type, state: 'active', cp: true, profileCount: 1 } }; users.set(email, u); return u; };
  const freelancer = (f) => {
    const u = mkUser(f.email, f.name, 'freelancer');
    tables.freelancer_profiles.push({ freelancer_id: u.id, headline: f.headline, summary: f.summary, city: f.city, employment_status: f.status, experience_summary: f.expSummary ?? null, availability_note: f.availability ?? null, profile_visibility: 'application_only', created_at: iso(-40) });
    const cvPath = `${u.id}/demo-cv.pdf`;
    const bytes = demoPdf([`${f.name} - CV`, 'SYNTHETIC DEMO CV: a fictional person. Not real data.', f.headline, `Skills: ${f.skills.join(', ')}`, ...(f.experience ?? []).map((e) => `${e.title}, ${e.org}`)]);
    const cv = { id: randomUUID(), freelancer_id: u.id, storage_path: cvPath, mime_type: 'application/pdf', size_bytes: bytes.length, original_name: `${f.slug}-synthetic-cv.pdf`, created_at: iso(-20) };
    tables.cv_versions.push(cv); files.set(cvPath, { bytes, type: 'application/pdf', owner: u.id, token: null });
    tables.freelancer_private.push({ freelancer_id: u.id, phone: f.phone, age_years: f.age, legal_name: null, current_cv_version_id: cv.id });
    tables.freelancer_verifications.push({ freelancer_id: u.id, kind: 'pan', state: 'demo_verified', provider: 'sandbox', provider_reference: null, is_demo: true, consent_id: null, result_meta: null, failure_code: null, format_checked_at: null, submitted_at: null, verified_at: null, updated_at: iso(-20) });
    f.interests.forEach((ind) => tables.freelancer_interests.push({ id: randomUUID(), freelancer_id: u.id, industry_id: ind, role_id: null }));
    f.skills.forEach((n, i) => tables.freelancer_skills.push({ freelancer_id: u.id, skill_id: skill(n), level: i === 0 ? 'advanced' : 'intermediate', years: i === 0 ? 2 : 1 }));
    (f.experience ?? []).forEach((e, i) => tables.experience_entries.push({ id: randomUUID(), freelancer_id: u.id, title: e.title, organisation_label: e.org, start_date: e.start, end_date: e.end ?? null, is_current: !e.end, description: e.description, responsibilities: null, outcomes: null, archived_at: null, visibility: 'application_only', sort_order: i }));
    (f.portfolio ?? []).forEach((p, i) => {
      const id = randomUUID();
      tables.portfolio_items.push({ id, freelancer_id: u.id, title: p.title, summary: p.summary, contribution_role: p.role, problem_brief: p.brief ?? null, deliverables_text: p.delivered ?? null, tools: p.tools, outcome: null, outcome_confirmed: false, is_redacted: p.redacted ?? false, public_url: null, visibility: 'application_only', archived_at: null, sort_order: i, period_start: p.start ?? null, period_end: p.end ?? null });
      (p.skills ?? []).forEach((n) => tables.portfolio_item_skills.push({ item_id: id, skill_id: skill(n) }));
    });
    return u;
  };
  const company = (c) => {
    const u = mkUser(c.email, c.owner, 'company');
    const co = { id: randomUUID(), owner_id: u.id, name: c.name, description: c.description, business_city: c.city, industry_id: c.industry ?? null, website: null, size_band: null, logo_path: null, social_links: [] };
    tables.companies.push(co);
    tables.company_private.push({ company_id: co.id, gstin: c.gstin, phone: c.phone, contact_email: c.email, address_line: c.address });
    tables.company_verifications.push({ ...blankVerification(co.id), ...(c.demoVerified ? { state: 'demo_verified', is_demo: true, provider: 'sandbox', verified_at: iso(-10) } : {}) });
    return { u, co };
  };
  const job = (co, j) => {
    const row = { id: randomUUID(), company_id: co.id, title: j.title, state: j.state ?? 'open', openings: j.openings ?? 1, hires_count: 0, city: j.remote ? null : j.city, is_remote: !!j.remote,
      published_at: j.state === 'draft' ? null : iso(-(j.age ?? 1)), description: j.description, deliverables: j.deliverables, acceptance_criteria: j.acceptance ?? null, tools: j.tools ?? [], revision_policy: j.revisions ?? null,
      duration_text: j.duration ?? null, working_hours_text: j.hours ?? null, start_date: null, deadline_at: iso(j.deadline), created_at: iso(-(j.age ?? 1) - 1),
      industry_id: j.industry, role_id: j.role, experience_level: j.level, job_type: j.type, pay_type: j.payType, pay_structure: j.payMax ? 'range' : 'fixed', pay_min_paise: j.payMin * 100, pay_max_paise: j.payMax ? j.payMax * 100 : null };
    tables.jobs.push(row);
    (j.required ?? []).forEach((n) => tables.job_skills.push({ job_id: row.id, skill_id: skill(n), requirement: 'required' }));
    (j.preferred ?? []).forEach((n) => tables.job_skills.push({ job_id: row.id, skill_id: skill(n), requirement: 'preferred' }));
    return row;
  };

  // Freelancer A: the demo protagonist (fictional early-career designer).
  const asha = freelancer({
    email: 'asha.demo@example.test', name: 'Asha Rao (Demo)', slug: 'asha-rao', phone: '+910000000101', age: 22, city: 'Pune', status: 'student',
    headline: 'UI designer and content writer (fictional demo profile)', summary: 'Final-year design student who builds clean, accessible app screens and writes clear product copy. Everything on this profile is fictional demo data.',
    expSummary: 'About 1.5 years of internships and small freelance projects (fictional).', availability: 'Weekdays after 4 pm and weekends (demo)',
    skills: ['Figma', 'UI design', 'Content writing', 'Communication'], interests: [2, 3],
    experience: [
      { title: 'Design intern', org: 'Fictional Studio Pvt Ltd (demo)', start: '2025-06-01', end: '2025-11-30', description: 'Designed onboarding screens and a small design system for a fictional fintech app.' },
      { title: 'Freelance designer', org: 'Self-employed (demo)', start: '2025-12-01', description: 'Logos, social posts and landing pages for fictional small businesses.' },
    ],
    portfolio: [
      { title: 'Onboarding flow for a savings app (demo case study)', summary: 'Five onboarding screens with large type and plain-language copy for first-time users.', role: 'Sole designer: research notes, wireframes and final screens', brief: 'First-time users dropped off before creating an account.', delivered: 'Figma file with five screens and a click-through prototype', tools: ['Figma'], skills: ['Figma', 'UI design'], start: '2025-07', end: '2025-08' },
      { title: 'Menu and social posts for a neighbourhood café (demo case study)', summary: 'A printable menu and six Instagram posts in a consistent style.', role: 'Designer and copywriter', delivered: 'Print-ready menu PDF and six post images', tools: ['Figma', 'Canva'], skills: ['Content writing', 'UI design'], start: '2026-01', end: '2026-02' },
    ],
  });
  // Freelancer B: a second account for permission demos (cannot see A's data).
  const ravi = freelancer({
    email: 'ravi.demo@example.test', name: 'Ravi Kumar (Demo)', slug: 'ravi-kumar', phone: '+910000000102', age: 27, city: 'Bengaluru', status: 'freelancing',
    headline: 'Frontend developer (fictional demo profile)', summary: 'React developer for dashboards and marketing sites. Fictional demo data.', skills: ['React', 'TypeScript', 'JavaScript'], interests: [1],
    experience: [{ title: 'Frontend developer', org: 'Fictional Web Co (demo)', start: '2023-04-01', end: '2025-12-31', description: 'Built React dashboards for fictional clients.' }],
    portfolio: [{ title: 'Admin dashboard rebuild (demo case study)', summary: 'Rebuilt a slow admin dashboard in React.', role: 'Frontend developer', tools: ['React', 'TypeScript'], skills: ['React', 'TypeScript'] }],
  });
  // Extra applicants so one job shows every status.
  const neha = freelancer({ email: 'neha.demo@example.test', name: 'Neha Shah (Demo applicant)', slug: 'neha-shah', phone: '+910000000103', age: 24, city: 'Ahmedabad', status: 'employed', headline: 'Visual designer (fictional)', summary: 'Fictional demo applicant.', skills: ['UI design'], interests: [2] });
  const arjun = freelancer({ email: 'arjun.demo@example.test', name: 'Arjun Menon (Demo applicant)', slug: 'arjun-menon', phone: '+910000000104', age: 21, city: 'Kochi', status: 'student', headline: 'Design student (fictional)', summary: 'Fictional demo applicant.', skills: ['Figma'], interests: [2] });
  const kavya = freelancer({ email: 'kavya.demo@example.test', name: 'Kavya Reddy (Demo applicant)', slug: 'kavya-reddy', phone: '+910000000105', age: 26, city: 'Hyderabad', status: 'freelancing', headline: 'Product designer (fictional)', summary: 'Fictional demo applicant.', skills: ['Figma', 'UI design'], interests: [2],
    // Usability test (Prompt 32): the best-matching applicant on the demo job had no work sample to judge.
    portfolio: [{ title: 'Sign-up screens for a fitness app (demo case study)', summary: 'Four mobile sign-up screens with clear progress and plain-language errors.', role: 'Sole designer: wireframes and final Figma screens', delivered: 'Figma file with four screens and a prototype', tools: ['Figma'], skills: ['Figma', 'UI design'], start: '2025-09', end: '2025-10' }] });

  // Company A: demo verified (DEMO ONLY, never a real verification). Company B: unverified, for permission and publish-gate demos.
  const a = company({ email: 'northwind.demo@example.test', owner: 'Priya (Northwind demo owner)', name: 'Northwind Demo Studio', city: 'Pune', industry: 2, gstin: '99DEMOX0011D1ZF', phone: '+910000000111', address: '1 Demo Street, Pune (fictional)', demoVerified: true,
    description: 'A fictional design and marketing studio used for the hackathon demo. Its verification is "Demo verified (demo only)", not a real GST check.' });
  const b = company({ email: 'contoso.demo@example.test', owner: 'Karan (Contoso demo owner)', name: 'Contoso Demo Labs (unverified)', city: 'Hyderabad', industry: 1, gstin: '99DEMOY0012D1ZD', phone: '+910000000112', address: '2 Demo Street, Hyderabad (fictional)',
    description: 'A fictional company with no verification. It cannot publish jobs.' });

  const jobs = {
    onboarding: job(a.co, { title: 'Mobile app onboarding screens (demo)', industry: 2, role: 20, level: 'fresher', type: 'one_time_project', payType: 'per_project', payMin: 25000, payMax: 40000, remote: true, deadline: 14, age: 3,
      description: 'We are redesigning the first five screens of a savings app for first-time users in small towns. You will design clear, accessible onboarding screens in Figma using our existing colours and type. This is fictional demo content.',
      deliverables: 'Five onboarding screens in Figma, a clickable prototype and a short note on the choices made.', acceptance: 'Screens follow the colour palette and pass a basic contrast check.', tools: ['Figma'], revisions: 'Two rounds of changes', duration: 'About two weeks', required: ['Figma', 'UI design'], preferred: ['Content writing'] }),
    bakery: job(a.co, { title: 'Brand refresh for a neighbourhood bakery (demo)', industry: 2, role: 21, level: 'fresher', type: 'one_time_project', payType: 'per_project', payMin: 18000, remote: false, city: 'Pune', deadline: 9, age: 12,
      description: 'A fictional family bakery wants a simple refreshed logo, a menu board and two social posts.', deliverables: 'Logo files (SVG and PNG), a menu board PDF and two social post images.', required: ['Figma'], preferred: ['Content writing'], revisions: 'Two rounds of changes', duration: 'Three weeks' }),
    react: job(a.co, { title: 'React dashboard bug fixes (demo)', industry: 1, role: 11, level: 'years_1_3', type: 'part_time', payType: 'per_hour', payMin: 600, payMax: 900, city: 'Bengaluru', deadline: 20, age: 2,
      description: 'Fix layout and data-loading bugs in a fictional internal React dashboard.', deliverables: 'Pull requests with fixes and a short change log.', required: ['React', 'TypeScript'], hours: 'About 10 hours a week, IST' }),
    instagram: job(a.co, { title: 'Instagram content for a local café (demo)', industry: 3, role: 31, level: 'fresher', type: 'part_time', payType: 'per_month', payMin: 12000, payMax: 18000, remote: true, deadline: 18, age: 1,
      description: 'Write captions and plan 12 posts a month for a fictional café.', deliverables: 'A monthly content calendar and 12 captions.', required: ['Content writing'], preferred: ['SEO'] }),
    books: job(a.co, { title: 'Monthly bookkeeping for a small shop (demo)', industry: 4, role: 41, level: 'years_1_3', type: 'part_time', payType: 'per_month', payMin: 15000, city: 'Pune', deadline: 25, age: 5,
      description: 'Keep the books for a fictional stationery shop each month.', deliverables: 'Monthly ledger and summary report.', required: ['Bookkeeping'] }),
    cad: job(a.co, { title: 'Floor-plan drafting in AutoCAD (demo)', industry: 5, role: 51, level: 'years_3_plus', type: 'one_time_project', payType: 'per_project', payMin: 20000, payMax: 30000, city: 'Mumbai', deadline: 11, age: 6,
      description: 'Draft floor plans for a fictional two-storey house from hand sketches.', deliverables: 'DWG and PDF floor plans for two floors.', required: ['AutoCAD'] }),
    tutor: job(a.co, { title: 'Weekend maths tutor for Class 8 (demo)', industry: 6, role: 61, level: 'fresher', type: 'part_time', payType: 'per_hour', payMin: 400, city: 'Chennai', deadline: 30, age: 4,
      description: 'Teach maths to a fictional Class 8 student on weekends.', deliverables: 'Two sessions a week and a short monthly progress note.', required: ['Teaching'], preferred: ['Communication'] }),
    draftB: job(b.co, { title: 'Draft by an unverified company (demo)', state: 'draft', industry: 1, role: 10, level: 'fresher', type: 'part_time', payType: 'per_hour', payMin: 500, remote: true, deadline: 20,
      description: 'Fictional draft. Publishing is refused because the company is not verified.', deliverables: 'Fictional deliverables.' }),
  };

  // ---- Prompt 4: demo marketplace (fictional employers, every name ends in "(demo)") -----------------------------------------
  // Re-running the seed is idempotent: buildDemoBase() starts with reset(), so these jobs are never duplicated. They exist only
  // in this local mock. Employers use the same "Demo verified (demo only)" state as Northwind; nothing is a real check.
  const demoCo = (key, name, city, industry, description) => company({ email: `${key}.demo@example.test`, owner: `${name} demo owner`, name, city, industry, gstin: null, phone: null, address: `${city} (fictional)`, demoVerified: true, description });
  const lumora = demoCo('lumora', 'Lumora Fintech (demo)', 'Bengaluru', 1, 'A fictional fintech start-up building savings tools. Demo employer for the hackathon.');
  const masala = demoCo('masala', 'Masala Lane Foods (demo)', 'Mumbai', 3, 'A fictional packaged-food brand selling online across India. Demo employer.');
  const pinecraft = demoCo('pinecraft', 'Pinecraft Studio (demo)', 'Pune', 2, 'A fictional brand and video studio. Demo employer.');
  const learnloop = demoCo('learnloop', 'LearnLoop Academy (demo)', 'Jaipur', 6, 'A fictional online tutoring academy. Demo employer.');
  const nestwise = demoCo('nestwise', 'Nestwise Homes (demo)', 'Hyderabad', 5, 'A fictional home-renovation company. Demo employer.');
  const tarang = demoCo('tarang', 'Tarang Analytics (demo)', 'Gurugram', 1, 'A fictional retail analytics consultancy. Demo employer.');
  const marketplace = [
    job(lumora.co, { title: 'Senior UI/UX Designer for a savings app (demo)', industry: 2, role: 20, level: 'years_3_plus', type: 'full_time', payType: 'per_month', payMin: 120000, payMax: 180000, remote: true, deadline: 21, age: 2,
      description: 'Lead the design of a fictional savings app used by first-time investors. You will own research, flows and the design system, and work closely with product and engineering.', deliverables: 'Research summary, end-to-end flows, a Figma design system and handed-off screens.', tools: ['Figma'], hours: 'Full-time, IST, flexible hours', required: ['Figma', 'UI design'], preferred: ['Product management'] }),
    job(lumora.co, { title: 'Backend Developer (Node.js) for payment reminders (demo)', industry: 1, role: 11, level: 'years_3_plus', type: 'full_time', payType: 'per_month', payMin: 100000, payMax: 160000, city: 'Bengaluru', deadline: 24, age: 3,
      description: 'Build and maintain the services that send savings reminders for a fictional fintech. Hybrid: two days a week in the Bengaluru office.', deliverables: 'Reminder service, API documentation and automated tests.', tools: ['Node.js', 'PostgreSQL'], hours: 'Hybrid, two office days a week', required: ['Node.js', 'SQL'], preferred: ['TypeScript'] }),
    job(tarang.co, { title: 'Data Analyst for retail sales dashboards (demo)', industry: 1, role: 12, level: 'years_1_3', type: 'one_time_project', payType: 'per_project', payMin: 45000, payMax: 70000, remote: true, deadline: 16, age: 4,
      description: 'Turn two years of fictional store sales data into clear Power BI dashboards for regional managers.', deliverables: 'Cleaned dataset, three dashboards and a short insight note.', tools: ['Power BI', 'Excel'], duration: 'About four weeks', required: ['Data analysis', 'Power BI'], preferred: ['SQL', 'Python'] }),
    job(tarang.co, { title: 'Python automation for weekly reports (demo)', industry: 1, role: 11, level: 'years_1_3', type: 'part_time', payType: 'per_hour', payMin: 700, payMax: 1100, remote: true, deadline: 19, age: 6,
      description: 'Automate a fictional weekly Excel reporting process with Python so it runs in minutes instead of hours.', deliverables: 'A documented Python script and a handover call.', hours: 'About 8 hours a week', required: ['Python'], preferred: ['Excel'] }),
    job(masala.co, { title: 'Performance marketer for Google Ads (demo)', industry: 3, role: 30, level: 'years_3_plus', type: 'part_time', payType: 'per_month', payMin: 60000, payMax: 85000, remote: true, deadline: 15, age: 1,
      description: 'Plan and run search and shopping campaigns for a fictional packaged-food brand during the festive season.', deliverables: 'Campaign plan, weekly performance report and optimisation notes.', required: ['Google Ads'], preferred: ['Data analysis'] }),
    job(masala.co, { title: 'Social media manager for a food brand (demo)', industry: 3, role: 31, level: 'years_1_3', type: 'part_time', payType: 'per_month', payMin: 25000, payMax: 35000, city: 'Mumbai', deadline: 22, age: 5,
      description: 'Plan, write and schedule Instagram and LinkedIn posts for a fictional food brand. Hybrid: one shoot day a month in Mumbai.', deliverables: 'Monthly calendar, 20 posts and a short monthly report.', required: ['Social media marketing', 'Copywriting'], preferred: ['Content writing'] }),
    job(masala.co, { title: 'Product description copywriter (demo)', industry: 3, role: 32, level: 'fresher', type: 'one_time_project', payType: 'per_project', payMin: 8000, payMax: 12000, remote: true, deadline: 12, age: 2,
      description: 'Write clear, appetising product descriptions for 40 fictional snack products.', deliverables: '40 descriptions of about 80 words each, with SEO keywords.', required: ['Copywriting'], preferred: ['SEO'] }),
    job(pinecraft.co, { title: 'Video editor for YouTube explainers (demo)', industry: 2, role: 21, level: 'years_1_3', type: 'part_time', payType: 'per_project', payMin: 6000, payMax: 9000, remote: true, deadline: 17, age: 3,
      description: 'Edit four short explainer videos a month for a fictional studio channel, with captions and simple motion titles.', deliverables: 'Four edited videos per month with captions.', tools: ['Premiere Pro'], required: ['Video editing'], preferred: ['Motion graphics'] }),
    job(pinecraft.co, { title: 'Illustrator for a children’s book cover (demo)', industry: 2, role: 22, level: 'fresher', type: 'one_time_project', payType: 'per_project', payMin: 15000, payMax: 22000, city: 'Pune', deadline: 26, age: 8,
      description: 'Illustrate a warm, colourful cover for a fictional picture book about monsoon in a small town.', deliverables: 'Two sketches, one final cover illustration and print-ready files.', required: ['Illustrator'], preferred: ['UI design'] }),
    job(learnloop.co, { title: 'Online English tutor for Class 6–8 (demo)', industry: 6, role: 61, level: 'fresher', type: 'part_time', payType: 'per_hour', payMin: 350, payMax: 500, remote: true, deadline: 28, age: 2,
      description: 'Teach spoken and written English to small online groups of fictional middle-school students.', deliverables: 'Three sessions a week and a monthly progress note per group.', hours: 'Evenings, 5 to 8 pm IST', required: ['Teaching', 'Communication'] }),
    job(learnloop.co, { title: 'Curriculum designer for a coding course (demo)', industry: 6, role: 60, level: 'years_3_plus', type: 'one_time_project', payType: 'per_project', payMin: 50000, payMax: 75000, remote: true, deadline: 20, age: 7,
      description: 'Design a 12-week beginner coding curriculum with weekly goals, exercises and assessments for a fictional academy.', deliverables: 'Curriculum outline, 12 lesson plans and assessment rubrics.', required: ['Curriculum design'], preferred: ['Python'] }),
    job(nestwise.co, { title: 'GST and accounts assistant (demo)', industry: 4, role: 42, level: 'years_1_3', type: 'part_time', payType: 'per_month', payMin: 18000, payMax: 24000, city: 'Hyderabad', deadline: 23, age: 4,
      description: 'Keep the books in Tally and prepare monthly GST returns for a fictional renovation company. On-site three days a week.', deliverables: 'Monthly ledger, GST working sheets and a summary for the owner.', hours: 'On-site, three days a week', required: ['Tally', 'GST filing'], preferred: ['Excel'] }),
    job(nestwise.co, { title: 'Operations coordinator for renovation projects (demo)', industry: 7, role: 71, level: 'fresher', type: 'full_time', payType: 'per_month', payMin: 22000, payMax: 28000, city: 'Hyderabad', deadline: 27, age: 1,
      description: 'Coordinate schedules, suppliers and customer updates for fictional home-renovation projects.', deliverables: 'Weekly project tracker and supplier follow-ups.', required: ['Operations', 'Communication'], preferred: ['Customer support'] }),
  ];

  return {
    ok: true, password: DEMO_PASSWORD,
    freelancers: { asha: asha.email, ravi: ravi.email, neha: neha.email, arjun: arjun.email, kavya: kavya.email },
    companies: { a: a.u.email, b: b.u.email },
    jobs: Object.fromEntries(Object.entries(jobs).map(([k, v]) => [k, v.id])),
    marketplaceJobs: marketplace.length,
  };
}

/** Handle one request. `req`: { method, url, headers, body, destroy? }; `res`: { setHeader, writeHead, end }. */
export async function handle(req, res) {
  const url = new URL(req.url, BASE); const path = url.pathname;
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'apikey, authorization, content-type, x-client-info, accept, accept-profile, content-profile, prefer, range, x-supabase-api-version, x-upsert, cache-control');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
  res.setHeader('access-control-expose-headers', 'content-range');
  if (req.method === 'OPTIONS') return send(res, 204);
  if (offline && !path.startsWith('/__admin/')) return req.destroy();
  if (!path.startsWith('/__admin/')) urls.push(`${req.method} ${req.url}`); // request LINES only, never bodies

  if (path.startsWith('/__admin/')) {
    const q = Object.fromEntries(url.searchParams); const u = users.get(q.email);
    switch (path) {
      case '/__admin/config': if (q.confirm !== undefined) config.confirm = q.confirm === '1'; return send(res, 200, config);
      case '/__admin/offline': offline = q.on === '1'; return send(res, 200, { offline });
      case '/__admin/ttl': config.ttl = Number(q.seconds); return send(res, 200, config);
      case '/__admin/storage-fail': storageFail = Number(q.count ?? 0); return send(res, 200, { storageFail });
      case '/__admin/min-age': settings.min_freelancer_age = q.value === undefined ? undefined : Number(q.value); return send(res, 200, { min: settings.min_freelancer_age ?? null });
      case '/__admin/pan': panMode = q.mode === 'sandbox' ? 'sandbox' : 'unavailable'; return send(res, 200, { panMode });
      case '/__admin/gst': if (q.mode) gstMode = q.mode === 'sandbox' ? 'sandbox' : 'unavailable'; if (q.down !== undefined) gstDown = q.down === 'adapter' || q.down === 'http' ? q.down : false; if (q.env) settings.environment = q.env; return send(res, 200, { gstMode, gstDown, env: settings.environment });
      case '/__admin/pfiles': return send(res, 200, [...pfiles].map(([p, f]) => ({ path: p.replace(/^[^/]+\//, '<uid>/'), size: f.bytes.length, type: f.type })));
      case '/__admin/job': {
        const c = u && tables.companies.find((x) => x.owner_id === u.id); if (!c) return send(res, 400, { ok: false });
        const job = { id: randomUUID(), company_id: c.id, title: q.title ?? 'Test job (test)', state: q.state ?? 'open', openings: Number(q.openings ?? 1), hires_count: 0, city: q.city ?? 'Mumbai', is_remote: q.remote === '1', published_at: new Date(Date.now() - Number(q.days ?? 0) * 86400000 - Number(q.n ?? 0) * 1000).toISOString(), description: q.description ?? 'Fictional discovery job description that is comfortably longer than fifty characters.', deliverables: 'Some fictional deliverables', deadline_at: new Date(Date.now() + (q.expired === '1' ? -3600000 : 20 * 86400000)).toISOString(), created_at: new Date().toISOString(),
          industry_id: q.industry ? Number(q.industry) : 2, role_id: q.role ? Number(q.role) : 20, experience_level: q.level ?? 'fresher', job_type: q.type ?? 'one_time_project', pay_type: q.paytype ?? 'per_project', pay_structure: q.struct ?? 'range', pay_min_paise: Number(q.min ?? 500000), pay_max_paise: (q.struct ?? 'range') === 'range' ? Number(q.max ?? 900000) : null };
        tables.jobs.push(job);
        for (const name of String(q.skills ?? '').split(',').filter(Boolean)) { const sk = tables.skills.find((s) => s.name === name); if (sk) tables.job_skills.push({ job_id: job.id, skill_id: sk.id, requirement: String(q.preferred ?? '').split(',').includes(name) ? 'preferred' : 'required' }); }
        return send(res, 200, job);
      }
      case '/__admin/seed-pipeline': { // test-only: ?email=<company> adds an open job with three synthetic applicants (all fictional)
        const c = u && tables.companies.find((x) => x.owner_id === u.id); if (!c) return send(res, 400, { ok: false });
        const sk = tables.skills.filter((s) => s.status !== 'pending').slice(0, 3); const now = Date.now();
        const job = { id: randomUUID(), company_id: c.id, title: 'Seed pipeline job (test)', state: 'open', openings: Number(q.openings ?? 1), hires_count: 0, city: 'Pune', is_remote: false, published_at: new Date(now - 86400000).toISOString(), description: 'Fictional job used to exercise the applicant pipeline, longer than fifty characters.', deliverables: 'Fictional deliverables', deadline_at: new Date(now + 20 * 86400000).toISOString(), created_at: new Date().toISOString(), industry_id: 2, role_id: 20, experience_level: 'fresher', job_type: 'one_time_project', pay_type: 'per_project', pay_structure: 'fixed', pay_min_paise: 500000, pay_max_paise: null };
        tables.jobs.push(job); sk.slice(0, 2).forEach((s) => tables.job_skills.push({ job_id: job.id, skill_id: s.id, requirement: 'required' }));
        const made = [];
        ['alpha', 'beta', 'gamma'].forEach((nm, i) => {
          const email = `${nm}-seed@example.test`; const f = { id: randomUUID(), email, password: 'Passw0rd!seed', meta: { account_type: 'freelancer', display_name: `Seed ${nm} (test)` }, confirmed: true, db: { role: 'freelancer', state: 'active', cp: true, profileCount: 1 } };
          users.set(email, f);
          tables.freelancer_profiles.push({ freelancer_id: f.id, headline: `Fictional ${nm} designer`, summary: 'Synthetic summary', city: 'Mumbai', employment_status: 'freelancing', experience_summary: i === 0 ? 'Two fictional years of design work' : null, availability_note: null, profile_visibility: 'application_only', created_at: new Date().toISOString() });
          tables.freelancer_private.push({ freelancer_id: f.id, phone: `+9100000000${i}0`, current_cv_version_id: null });
          tables.freelancer_interests.push({ id: randomUUID(), freelancer_id: f.id, industry_id: 2, role_id: null });
          const cv = { id: randomUUID(), freelancer_id: f.id, storage_path: `${f.id}/cv.pdf`, mime_type: 'application/pdf', size_bytes: 1000, original_name: 'cv.pdf', created_at: new Date().toISOString() }; tables.cv_versions.push(cv); tables.freelancer_private.find((x) => x.freelancer_id === f.id).current_cv_version_id = cv.id;
          tables.freelancer_verifications.push({ freelancer_id: f.id, kind: 'pan', state: 'demo_verified', provider: 'sandbox', provider_reference: null, is_demo: true, consent_id: null, result_meta: null, failure_code: null, format_checked_at: null, submitted_at: null, verified_at: null, updated_at: new Date().toISOString() });
          (i === 2 ? [] : sk.slice(0, i === 0 ? 3 : 1)).forEach((s) => tables.freelancer_skills.push({ freelancer_id: f.id, skill_id: s.id, level: 'intermediate', years: 2 }));
          if (i === 0) { tables.experience_entries.push({ id: randomUUID(), freelancer_id: f.id, title: 'Fictional intern', organisation_label: 'Org (test)', start_date: '2024-01-01', end_date: null, is_current: true, description: null, responsibilities: null, outcomes: null, archived_at: null, visibility: 'application_only', sort_order: 0 }); tables.portfolio_items.push({ id: randomUUID(), freelancer_id: f.id, title: 'Fictional logo set', summary: 'Synthetic', contribution_role: 'Sole designer', problem_brief: null, deliverables_text: null, tools: ['Figma'], outcome: null, outcome_confirmed: false, is_redacted: false, public_url: null, visibility: 'application_only', archived_at: null, sort_order: 0, period_start: null, period_end: null }); }
          const a = { id: randomUUID(), job_id: job.id, freelancer_id: f.id, status: 'applied', note: i === 0 ? 'Happy to help (test)' : null, cv_version_id: cv.id, viewed_at: null, decided_at: null, created_at: new Date(now - (3 - i) * 3600000).toISOString() };
          tables.applications.push(a); tables.application_snapshots.push({ application_id: a.id, schema_version: 2, snapshot: buildSnapshot(f.id) }); logStatus(a.id, null, 'applied', f.id); made.push({ email, applicationId: a.id });
        });
        return send(res, 200, { ok: true, jobId: job.id, made });
      }
      case '/__admin/fail-sends': mockNet.failSends = Number(q.count ?? 0); return send(res, 200, { failSends: mockNet.failSends });
      case '/__admin/reminders': return send(res, 200, runReminders());
      case '/__admin/notifications': return send(res, 200, tables.notifications.map((n) => ({ to: userById(n.recipient_id)?.email, type: n.type, title: n.title, read: !!n.read_at })));
      case '/__admin/clear-audit': tables.audit_events.length = 0; return send(res, 200, { ok: true });
      case '/__admin/dev-session': { // DEV PREVIEW switcher (src/dev): a normal session for the seeded FICTIONAL demo account of that role. Exists only in this local mock; real Supabase has no such route.
        const demoEmail = q.role === 'company' ? 'northwind.demo@example.test' : q.role === 'freelancer' ? 'asha.demo@example.test' : null;
        const du = demoEmail ? users.get(demoEmail) : undefined;
        if (!du) return send(res, 404, { error: 'demo_not_seeded' });
        return send(res, 200, session(du));
      }
      case '/__admin/complete': if (u) u.db.cp = true; return send(res, 200, { ok: !!u });
      case '/__admin/role': if (u) u.db.role = q.role; return send(res, 200, { ok: !!u });
      case '/__admin/noprofile': if (u) u.db.profileCount = 0; return send(res, 200, { ok: !!u });
      case '/__admin/suspend': if (u) u.db.state = 'suspended'; return send(res, 200, { ok: !!u });
      case '/__admin/expire': refresh = new Map([...refresh].filter(([, e]) => e !== q.email)); return send(res, 200, { ok: true });
      case '/__admin/emails': return send(res, 200, mails);
      case '/__admin/urls': return send(res, 200, urls);
      case '/__admin/files': return send(res, 200, [...files].map(([p, f]) => ({ path: p.replace(/^[^/]+\//, '<uid>/'), size: f.bytes.length, type: f.type, head: [...f.bytes.subarray(0, 5)] })));
      case '/__admin/dump': return send(res, 200, { tables, users: [...users.values()].map((x) => ({ email: x.email, meta: x.meta, db: x.db })), files: [...files.keys()], settings });
      case '/__admin/state': return send(res, 200, [...users.values()].map((x) => ({ email: x.email, confirmed: x.confirmed, role: x.db.role, metaType: x.meta.account_type, profiles: x.db.profileCount })));
      case '/__admin/demo-base': return send(res, 200, buildDemoBase()); // DEMO ONLY: see scripts/dev/demo-seed.mjs and docs/DEMO_SCRIPT.md
      case '/__admin/reset': reset(); analyticsCalls = []; return send(res, 200, { ok: true });
      case '/__admin/analytics': return send(res, 200, analyticsCalls);
    }
    return send(res, 404, {});
  }

  // ---- GoTrue ----
  if (path === '/auth/v1/health') return send(res, 200, { name: 'GoTrue (mock)' });
  if (path === '/auth/v1/signup' && req.method === 'POST') {
    const b = await readBody(req); const email = String(b.email ?? '').toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return authErr(res, 422, 'email_address_invalid', 'Email address is invalid');
    if (String(b.password ?? '').length < 8) return authErr(res, 422, 'weak_password', 'Password should be at least 8 characters.');
    if (users.has(email)) { if (config.confirm) return send(res, 200, { ...publicUser(users.get(email)), identities: [] }); return authErr(res, 422, 'user_already_exists', 'User already registered'); }
    const type = b.data?.account_type;
    if (type !== 'freelancer' && type !== 'company') return authErr(res, 500, 'unexpected_failure', 'Database error saving new user');
    const u = { id: randomUUID(), email, password: b.password, meta: b.data ?? {}, confirmed: !config.confirm, db: { role: type, state: 'active', cp: false, profileCount: 1 } };
    users.set(email, u);
    if (config.confirm) { const token = randomUUID(); verifyTokens.set(token, { type: 'signup', email, redirect: b.redirect_to ?? url.searchParams.get('redirect_to') ?? BASE }); mails.push({ type: 'signup', to: email, tokenHash: token, redirectTo: verifyTokens.get(token).redirect, link: `${BASE}/auth/v1/verify?token=${token}&type=signup&redirect_to=${encodeURIComponent(verifyTokens.get(token).redirect)}` }); return send(res, 200, publicUser(u)); }
    return send(res, 200, session(u));
  }
  if (path === '/auth/v1/token' && req.method === 'POST') {
    const grant = url.searchParams.get('grant_type'); const b = await readBody(req);
    if (grant === 'password') { const u = users.get(String(b.email ?? '').toLowerCase()); if (!u || u.password !== b.password) return authErr(res, 400, 'invalid_credentials', 'Invalid login credentials'); if (!u.confirmed) return authErr(res, 400, 'email_not_confirmed', 'Email not confirmed'); return send(res, 200, session(u)); }
    if (grant === 'refresh_token') { const email = refresh.get(b.refresh_token); if (!email) return authErr(res, 400, 'refresh_token_not_found', 'Invalid Refresh Token'); refresh.delete(b.refresh_token); return send(res, 200, session(users.get(email))); }
    if (grant === 'pkce') { const email = codes.get(b.auth_code); if (!email) return authErr(res, 400, 'validation_failed', 'invalid code'); codes.delete(b.auth_code); return send(res, 200, session(users.get(email))); }
    return authErr(res, 400, 'validation_failed', 'unsupported grant');
  }
  if (path === '/auth/v1/verify' && req.method === 'GET') {
    // Like Supabase: each link works once; an expired or used link redirects to redirect_to with the error in the hash.
    const token = url.searchParams.get('token'); const v = verifyTokens.get(token);
    if (!v) { res.writeHead(303, { location: `${url.searchParams.get('redirect_to') ?? BASE}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired` }); return res.end(); }
    verifyTokens.delete(token); users.get(v.email).confirmed = true; return redirectWithCode(res, v.redirect, v.email);
  }
  if (path === '/auth/v1/verify' && req.method === 'POST') {
    // verifyOtp({ token_hash, type }): the custom "token hash" email template. Single-use; returns a session.
    const b = await readBody(req); const token = b.token_hash ?? b.token; const v = verifyTokens.get(token);
    if (!v || (b.type === 'recovery') !== (v.type === 'recovery')) return send(res, 403, { code: 403, error_code: 'otp_expired', msg: 'Email link is invalid or has expired' });
    verifyTokens.delete(token); const u = users.get(v.email); u.confirmed = true; return send(res, 200, session(u));
  }
  if (path === '/auth/v1/recover' && req.method === 'POST') { const b = await readBody(req); const email = String(b.email ?? '').toLowerCase(); if (users.has(email)) { const token = randomUUID(); verifyTokens.set(token, { type: 'recovery', email, redirect: b.redirect_to ?? url.searchParams.get('redirect_to') ?? BASE }); mails.push({ type: 'recovery', to: email, tokenHash: token, redirectTo: verifyTokens.get(token).redirect, link: `${BASE}/auth/v1/verify?token=${token}&type=recovery&redirect_to=${encodeURIComponent(verifyTokens.get(token).redirect)}` }); } return send(res, 200, {}); }
  if (path === '/auth/v1/resend' && req.method === 'POST') { const b = await readBody(req); const u = users.get(String(b.email ?? '').toLowerCase()); if (u && !u.confirmed) { const token = randomUUID(); verifyTokens.set(token, { type: 'signup', email: u.email, redirect: url.searchParams.get('redirect_to') ?? b.redirect_to ?? BASE }); /* like Supabase: the requested, allow-listed redirect */ mails.push({ type: 'signup', to: u.email, tokenHash: token, redirectTo: verifyTokens.get(token).redirect, link: `${BASE}/auth/v1/verify?token=${token}&type=signup&redirect_to=${encodeURIComponent(verifyTokens.get(token).redirect)}` }); } return send(res, 200, {}); }
  if (path === '/auth/v1/user') { const u = userFromBearer(req); if (!u) return authErr(res, 401, 'bad_jwt', 'invalid token'); if (req.method === 'PUT') { const b = await readBody(req); if (b.password) { if (String(b.password).length < 8) return authErr(res, 422, 'weak_password', 'weak'); if (b.password === u.password) return authErr(res, 422, 'same_password', 'same'); u.password = b.password; } } return send(res, 200, publicUser(u)); }
  if (path === '/auth/v1/logout') return send(res, 204);

  // ---- Edge Function: verify-pan (the real core) ----
  if (path === '/functions/v1/verify-pan' && req.method === 'POST') {
    const u = userFromBearer(req); if (!u) return send(res, 401, { ok: false, code: 'bad_request' });
    if (u.db.role !== 'freelancer') return send(res, 403, { ok: false, code: 'not_available' });
    const result = await runVerifyPan(u, await readBody(req));
    return send(res, result.ok ? 200 : 422, result);
  }

  // ---- Edge Function: verify-gst (the real core) ----
  if (path === '/functions/v1/verify-gst' && req.method === 'POST') {
    const u = userFromBearer(req); if (!u) return send(res, 401, { ok: false, code: 'bad_request' });
    if (gstDown === 'http') return send(res, 503, { message: 'service unavailable' });
    if (u.db.role !== 'company') return send(res, 403, { ok: false, code: 'not_available' });
    const result = await runVerifyGst(u, await readBody(req));
    return send(res, result.ok ? 200 : 422, result);
  }

  if (path.startsWith('/storage/v1/')) return storage(req, res, url, userFromBearer(req));
  if (path.startsWith('/rest/v1/')) return rest(req, res, url, userFromBearer(req), path.slice('/rest/v1/'.length));
  return send(res, 404, {});
}
