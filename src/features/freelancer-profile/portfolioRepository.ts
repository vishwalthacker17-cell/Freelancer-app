// Portfolio ("work samples"). Everything here is FREELANCER SUPPLIED and is never
// described as verified. Ownership is enforced by RLS (own rows only); media follow
// the register-then-upload rule of the private `portfolio-private` bucket:
//   1. validate locally (extension, size, real type from the first bytes);
//   2. insert a `portfolio_media` row whose path is `<user id>/<item id>/<random>.<ext>`;
//   3. upload the bytes to exactly that path (Storage allows it only because the row exists).
// Storage paths are internal: they are used to sign a 60-second link and are never
// shown, logged or put in a URL.
import * as Crypto from 'expo-crypto';

import {
  MAX_MEDIA_PER_ITEM,
  MEDIA_MAX_BYTES,
  MEDIA_TYPES,
  detectMediaType,
  mediaExtensionOf,
  monthToDate,
  parseTools,
  validateMediaMeta,
  type MediaExt,
  type PortfolioInput,
} from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { ContentVisibility } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

export type MediaInfo = { id: string; kind: 'image' | 'document'; mimeType: string; sizeBytes: number; path: string };

export type PortfolioItem = PortfolioInput & {
  id: string;
  archived: boolean;
  media: MediaInfo[];
};

export type PickedMedia = { uri: string; name: string; size: number | null; webFile?: Blob };

export const EMPTY_PORTFOLIO: PortfolioInput = {
  title: '',
  summary: '',
  contributionRole: '',
  problemBrief: '',
  deliverables: '',
  tools: '',
  periodStart: '',
  periodEnd: '',
  outcome: '',
  outcomeConfirmed: false,
  isRedacted: false,
  publicUrl: '',
  visibility: 'private', // private until the owner chooses otherwise
  skillIds: [],
};

async function requireUser(): Promise<string> {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
}

const COLUMNS =
  'id, title, summary, contribution_role, problem_brief, deliverables_text, tools, period_start, period_end, outcome, outcome_confirmed, is_redacted, public_url, visibility, archived_at';
const toMonth = (d: string | null) => (d ? d.slice(0, 7) : '');

type Row = {
  id: string;
  title: string;
  summary: string;
  contribution_role: string;
  problem_brief: string | null;
  deliverables_text: string | null;
  tools: string[];
  period_start: string | null;
  period_end: string | null;
  outcome: string | null;
  outcome_confirmed: boolean;
  is_redacted: boolean;
  public_url: string | null;
  visibility: ContentVisibility;
  archived_at: string | null;
};

function toItem(r: Row, skillIds: string[], media: MediaInfo[]): PortfolioItem {
  return {
    id: r.id,
    title: r.title,
    summary: r.summary,
    contributionRole: r.contribution_role,
    problemBrief: r.problem_brief ?? '',
    deliverables: r.deliverables_text ?? '',
    tools: (r.tools ?? []).join(', '),
    periodStart: toMonth(r.period_start),
    periodEnd: toMonth(r.period_end),
    outcome: r.outcome ?? '',
    outcomeConfirmed: r.outcome_confirmed,
    isRedacted: r.is_redacted,
    publicUrl: r.public_url ?? '',
    visibility: r.visibility,
    archived: r.archived_at !== null,
    skillIds,
    media,
  };
}

async function loadExtras(ids: string[]): Promise<{ skills: Map<string, string[]>; media: Map<string, MediaInfo[]> }> {
  const skills = new Map<string, string[]>();
  const media = new Map<string, MediaInfo[]>();
  if (!ids.length) return { skills, media };
  const supabase = getSupabase();
  const [s, m] = await Promise.all([
    supabase.from('portfolio_item_skills').select('item_id, skill_id').in('item_id', ids),
    supabase.from('portfolio_media').select('id, item_id, kind, mime_type, size_bytes, storage_path').in('item_id', ids).order('created_at', { ascending: true }),
  ]);
  if (s.error) throw s.error;
  if (m.error) throw m.error;
  for (const r of s.data ?? []) skills.set(r.item_id, [...(skills.get(r.item_id) ?? []), r.skill_id]);
  for (const r of m.data ?? []) {
    media.set(r.item_id, [...(media.get(r.item_id) ?? []), { id: r.id, kind: r.kind, mimeType: r.mime_type, sizeBytes: r.size_bytes, path: r.storage_path }]);
  }
  return { skills, media };
}

/** The caller's own items in their chosen order. Archived items only when asked for. */
export async function listPortfolio(opts: { includeArchived?: boolean } = {}): Promise<PortfolioItem[]> {
  try {
    const uid = await requireUser();
    let q = getSupabase().from('portfolio_items').select(COLUMNS).eq('freelancer_id', uid);
    if (!opts.includeArchived) q = q.is('archived_at', null);
    const { data, error } = await q.order('sort_order', { ascending: true }).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    const { skills, media } = await loadExtras(rows.map((r) => r.id));
    return rows.map((r) => toItem(r, skills.get(r.id) ?? [], media.get(r.id) ?? []));
  } catch (e) {
    logSafe('portfolio.list', e);
    throw toAppError(e);
  }
}

/**
 * How many of the caller's live work samples are "Only me" (private). Used on the apply preview so a freelancer
 * knows a sample will be left out (usability test, Prompt 32). Count only: no titles, no media.
 */
export async function countPrivatePortfolioItems(): Promise<number> {
  try {
    const uid = await requireUser();
    const { count, error } = await getSupabase().from('portfolio_items').select('id', { count: 'exact', head: true })
      .eq('freelancer_id', uid).eq('visibility', 'private').is('archived_at', null);
    if (error) throw error;
    return count ?? 0;
  } catch (e) {
    logSafe('portfolio.count_private', e);
    return 0; // a hint only: never block applying because of it
  }
}

export async function getPortfolioItem(id: string): Promise<PortfolioItem | null> {
  if (!isUuid(id)) return null;
  try {
    const uid = await requireUser();
    const { data, error } = await getSupabase().from('portfolio_items').select(COLUMNS).eq('id', id).eq('freelancer_id', uid).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const { skills, media } = await loadExtras([id]);
    return toItem(data as Row, skills.get(id) ?? [], media.get(id) ?? []);
  } catch (e) {
    logSafe('portfolio.get', e);
    throw toAppError(e);
  }
}

function payload(input: PortfolioInput) {
  const outcome = input.outcome.trim();
  return {
    title: input.title.trim(),
    summary: input.summary.trim(),
    contribution_role: input.contributionRole.trim(),
    problem_brief: input.problemBrief.trim() || null,
    deliverables_text: input.deliverables.trim() || null,
    tools: parseTools(input.tools),
    period_start: input.periodStart ? monthToDate(input.periodStart) : null,
    period_end: input.periodEnd ? monthToDate(input.periodEnd) : null,
    // An outcome is only stored together with the owner's confirmation that they can substantiate it.
    outcome: outcome || null,
    outcome_confirmed: outcome ? input.outcomeConfirmed : false,
    is_redacted: input.isRedacted,
    public_url: input.publicUrl.trim() || null,
    visibility: input.visibility,
  };
}

async function syncSkills(itemId: string, skillIds: string[]): Promise<void> {
  const supabase = getSupabase();
  const cur = await supabase.from('portfolio_item_skills').select('skill_id').eq('item_id', itemId);
  if (cur.error) throw cur.error;
  const have = new Set((cur.data ?? []).map((r) => r.skill_id));
  const want = new Set(skillIds);
  const remove = [...have].filter((s) => !want.has(s));
  const add = [...want].filter((s) => !have.has(s));
  if (remove.length) {
    const d = await supabase.from('portfolio_item_skills').delete().eq('item_id', itemId).in('skill_id', remove);
    if (d.error) throw d.error;
  }
  if (add.length) {
    const i = await supabase.from('portfolio_item_skills').insert(add.map((skill_id) => ({ item_id: itemId, skill_id })));
    if (i.error) throw i.error;
  }
}

/** Creates (id = null) or updates an item. Returns its id. */
export async function savePortfolioItem(id: string | null, input: PortfolioInput): Promise<string> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    let itemId = id;
    if (itemId) {
      if (!isUuid(itemId)) throw new AppError('validation', 'That project could not be found.', 'bad_id');
      const { error } = await supabase.from('portfolio_items').update(payload(input)).eq('id', itemId).eq('freelancer_id', uid);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from('portfolio_items').insert({ freelancer_id: uid, ...payload(input) }).select('id').single();
      if (error) throw error;
      itemId = data.id;
    }
    await syncSkills(itemId, input.skillIds);
    return itemId;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('portfolio.save', e);
    throw toAppError(e);
  }
}

export async function setPortfolioArchived(id: string, archived: boolean): Promise<void> {
  if (!isUuid(id)) throw new AppError('validation', 'That project could not be found.', 'bad_id');
  try {
    const { error } = await getSupabase().from('portfolio_items').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id);
    if (error) throw error;
  } catch (e) {
    logSafe('portfolio.archive', e);
    throw toAppError(e);
  }
}

/** Deletes the item AND its files (files first, so no unreachable private objects remain). */
export async function deletePortfolioItem(id: string): Promise<void> {
  if (!isUuid(id)) throw new AppError('validation', 'That project could not be found.', 'bad_id');
  try {
    const supabase = getSupabase();
    const media = await supabase.from('portfolio_media').select('storage_path').eq('item_id', id);
    if (media.error) throw media.error;
    const paths = (media.data ?? []).map((m) => m.storage_path);
    if (paths.length) {
      const rm = await supabase.storage.from('portfolio-private').remove(paths);
      if (rm.error) throw rm.error;
    }
    const { error } = await supabase.from('portfolio_items').delete().eq('id', id);
    if (error) throw error;
  } catch (e) {
    logSafe('portfolio.delete', e);
    throw toAppError(e);
  }
}

export async function reorderPortfolio(orderedIds: string[]): Promise<void> {
  if (!orderedIds.every(isUuid)) throw new AppError('validation', 'That project could not be found.', 'bad_id');
  try {
    const { error } = await getSupabase().rpc('reorder_profile_items', { p_kind: 'portfolio', p_ids: orderedIds });
    if (error) throw error;
  } catch (e) {
    logSafe('portfolio.reorder', e);
    throw toAppError(e);
  }
}

// ---- media -------------------------------------------------------------------------------------------------------------

async function readBytes(file: PickedMedia): Promise<ArrayBuffer> {
  if (file.webFile) return file.webFile.arrayBuffer();
  return (await fetch(file.uri)).arrayBuffer();
}

/** Validates, registers and uploads one preview file for an item the caller owns. */
export async function addMedia(itemId: string, existingCount: number, file: PickedMedia): Promise<void> {
  if (!isUuid(itemId)) throw new AppError('validation', 'Save the project first, then add files.', 'bad_id');
  if (existingCount >= MAX_MEDIA_PER_ITEM) throw new AppError('validation', `You can attach at most ${MAX_MEDIA_PER_ITEM} files to a project.`, 'too_many_media');
  const metaProblem = validateMediaMeta(file);
  if (metaProblem) throw new AppError('validation', metaProblem, 'media_invalid');
  let registeredId: string | null = null;
  try {
    const uid = await requireUser();
    const bytes = await readBytes(file);
    if (bytes.byteLength === 0) throw new AppError('validation', 'That file is empty.', 'media_empty');
    if (bytes.byteLength > MEDIA_MAX_BYTES) throw new AppError('validation', 'The file is too large. The maximum size is 10 MB.', 'media_too_large');
    const real = detectMediaType(new Uint8Array(bytes.slice(0, 12)));
    if (!real || real !== mediaExtensionOf(file.name)) throw new AppError('validation', 'This does not look like a valid PNG, JPG, WEBP or PDF file.', 'media_type_mismatch');
    const ext: MediaExt = real;
    const path = `${uid}/${itemId}/${Crypto.randomUUID()}.${ext}`;
    const supabase = getSupabase();
    const reg = await supabase
      .from('portfolio_media')
      .insert({ item_id: itemId, freelancer_id: uid, storage_path: path, mime_type: MEDIA_TYPES[ext], size_bytes: bytes.byteLength, kind: ext === 'pdf' ? 'document' : 'image' })
      .select('id')
      .single();
    if (reg.error) throw reg.error;
    registeredId = reg.data.id;
    const up = await supabase.storage.from('portfolio-private').upload(path, bytes, { contentType: MEDIA_TYPES[ext], upsert: false });
    if (up.error) throw up.error;
  } catch (e) {
    if (registeredId) await getSupabase().from('portfolio_media').delete().eq('id', registeredId); // do not keep a record without a file
    if (e instanceof AppError) throw e;
    logSafe('portfolio.media.add', e);
    const err = toAppError(e);
    throw err.kind === 'unknown' ? new AppError('network', 'The upload did not finish. Check your connection and try again.', 'media_upload_failed') : err;
  }
}

export async function removeMedia(media: MediaInfo): Promise<void> {
  if (!isUuid(media.id)) throw new AppError('validation', 'That file could not be found.', 'bad_id');
  try {
    const supabase = getSupabase();
    const rm = await supabase.storage.from('portfolio-private').remove([media.path]);
    if (rm.error) throw rm.error;
    const { error } = await supabase.from('portfolio_media').delete().eq('id', media.id);
    if (error) throw error;
  } catch (e) {
    logSafe('portfolio.media.remove', e);
    throw toAppError(e);
  }
}

/** A 60-second link for the OWNER's own preview; used immediately, never stored or logged. */
export async function getMediaUrl(path: string): Promise<string> {
  try {
    const { data, error } = await getSupabase().storage.from('portfolio-private').createSignedUrl(path, 60);
    if (error || !data?.signedUrl) throw error ?? new AppError('not_found', 'That file could not be opened.', 'media_missing');
    return data.signedUrl;
  } catch (e) {
    logSafe('portfolio.media.url', e);
    throw toAppError(e);
  }
}
