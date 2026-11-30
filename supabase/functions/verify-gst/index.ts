// Edge Function `verify-gst` (Deno). Thin wrapper around ../_shared/verify-gst-core.ts.
//
// NOT EXECUTED in the authoring environment (no Deno / Supabase CLI available):
// the core is covered by `npm run test:gst` and the PGlite integration test, but
// this entry point must be run with `supabase functions serve` and reviewed
// before deployment. Do NOT deploy without the backend owner's approval.
//
// Secrets (server-side only, never in Git):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY  (platform-provided)
//   GST_VERIFIER = sandbox | provider | (unset = unavailable)
//
// The client never sends the GSTIN: it is read from the owner's private record
// here and passed only to the verifier adapter. Nothing sensitive is logged.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2';

import {
  createGstProviderVerifier,
  handleVerifyGst,
  sandboxGstVerifier,
  type VerifyGstRequest,
  type VerifyGstStore,
} from '../_shared/verify-gst-core.ts';

const cors = {
  'access-control-allow-origin': '*', // restrict to the app's web origin(s) before production
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

function parseRequest(raw: any): VerifyGstRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.action === 'status' || raw.action === 'defer') return { action: raw.action };
  if (raw.action === 'verify' && typeof raw.consentVersion === 'string') {
    return { action: 'verify', consentVersion: raw.consentVersion };
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'bad_request' });

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';

    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!);
    const { data: auth } = await anon.auth.getUser(token);
    const userId = auth.user?.id;
    if (!userId) return json(401, { ok: false, code: 'bad_request' });

    const request = parseRequest(await req.json().catch(() => null));
    if (!request) return json(400, { ok: false, code: 'bad_request' });

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    // The caller must be an active company (trusted profile row).
    const { data: profile } = await admin.from('profiles').select('role, account_state').eq('id', userId).maybeSingle();
    if (!profile || profile.role !== 'company' || profile.account_state !== 'active') {
      return json(403, { ok: false, code: 'not_available' });
    }

    const { data: rows } = await admin.from('app_settings').select('key, value').in('key', ['environment', 'allow_demo_verification']);
    const setting = (k: string) => rows?.find((r: any) => r.key === k)?.value;

    const store: VerifyGstStore = {
      async getCompany(uid) {
        const { data: c } = await admin.from('companies').select('id, name').eq('owner_id', uid).maybeSingle();
        if (!c) return null;
        const { data: p } = await admin.from('company_private').select('gstin').eq('company_id', c.id).maybeSingle();
        const { data: v } = await admin.from('company_verifications').select('state').eq('company_id', c.id).maybeSingle();
        return { companyId: c.id as string, name: c.name as string, gstin: (p?.gstin as string | null) ?? null, state: (v?.state as any) ?? 'not_started' };
      },
      async recordConsent(uid, noticeVersion, provider) {
        const { data, error } = await admin
          .from('consent_records')
          .insert({ user_id: uid, purpose: 'gst_verification', notice_version: noticeVersion, provider })
          .select('id')
          .single();
        if (error) throw new Error('consent_write_failed');
        return data.id as string;
      },
      async upsertVerification(companyId, f) {
        const { error } = await admin.from('company_verifications').upsert({ company_id: companyId, kind: 'gst', ...f }, { onConflict: 'company_id' });
        if (error) throw new Error('verification_write_failed');
      },
      async countRecentAttempts(uid, sinceIso) {
        const { count } = await admin
          .from('audit_events')
          .select('id', { count: 'exact', head: true })
          .eq('actor_id', uid)
          .eq('action', 'gst_verification')
          .gte('created_at', sinceIso);
        return count ?? 0;
      },
      async audit(uid, action, meta) {
        await admin.from('audit_events').insert({ actor_id: uid, action, entity_type: 'company', entity_id: uid, meta });
      },
    };

    const configured = Deno.env.get('GST_VERIFIER');
    const result = await handleVerifyGst(userId, request, {
      configuredMode: configured === 'sandbox' ? 'sandbox' : configured === 'provider' ? 'provider' : 'unavailable',
      verifier: configured === 'sandbox' ? sandboxGstVerifier : configured === 'provider' ? createGstProviderVerifier() : null,
      settings: {
        environment: typeof setting('environment') === 'string' ? setting('environment') : 'production',
        allowDemoVerification: setting('allow_demo_verification') === true,
      },
      store,
      now: () => new Date(),
      log: (event, fields) => console.log(JSON.stringify({ event, ...fields })),
    });
    return json(result.ok ? 200 : 422, result);
  } catch {
    console.log(JSON.stringify({ event: 'gst_function_error' }));
    return json(500, { ok: false, code: 'not_available' });
  }
});
