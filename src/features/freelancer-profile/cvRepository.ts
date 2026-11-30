// CV upload / replace / download for the signed-in freelancer.
//
// Flow (matches the storage policies in migration 10: nothing is trusted from the
// client path alone):
//   1. validate the file locally (type by extension AND by its first bytes, size);
//   2. REGISTER the file: insert a `cv_versions` row whose path is
//      `<user id>/<random uuid>.<ext>` (immutable metadata, private);
//   3. UPLOAD the bytes to the private `cvs` bucket at exactly that path (allowed
//      only because the row exists);
//   4. make it the current CV (`freelancer_private.current_cv_version_id`).
// Replacing a CV adds a new immutable version; an application keeps pointing at
// the exact version it submitted. Only metadata is stored in tables; only a
// short-lived signed URL (never stored or logged) is used to preview/download.
import * as Crypto from 'expo-crypto';

import {
  CV_MAX_BYTES,
  CV_TYPES,
  cvExtensionOf,
  detectCvType,
  validateCvMeta,
  type CvExt,
} from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

/** A file chosen with the document picker. */
export type PickedFile = {
  uri: string;
  name: string;
  size: number | null;
  /** Web only: the File object. */
  webFile?: Blob;
};

export type CvInfo = {
  id: string;
  originalName: string;
  sizeBytes: number;
  createdAt: string;
  isCurrent: boolean;
};

/** A registered-but-possibly-not-uploaded CV (kept so a failed upload can be retried). */
export type PendingCv = { id: string; path: string; ext: CvExt };

async function requireUser(): Promise<string> {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
}

async function readBytes(file: PickedFile): Promise<ArrayBuffer> {
  if (file.webFile) return file.webFile.arrayBuffer();
  const res = await fetch(file.uri);
  return res.arrayBuffer();
}

/** Reads the file, checks its REAL type from the first bytes and its size. */
async function inspect(file: PickedFile): Promise<{ bytes: ArrayBuffer; ext: CvExt }> {
  const metaProblem = validateCvMeta(file);
  if (metaProblem) throw new AppError('validation', metaProblem, 'cv_invalid');
  const bytes = await readBytes(file);
  if (bytes.byteLength === 0) throw new AppError('validation', 'That file is empty.', 'cv_empty');
  if (bytes.byteLength > CV_MAX_BYTES) throw new AppError('validation', 'The file is too large. The maximum size is 5 MB.', 'cv_too_large');
  const real = detectCvType(new Uint8Array(bytes.slice(0, 8)));
  const claimed = cvExtensionOf(file.name);
  // A mismatch between the extension and the real content means a renamed/unsupported file.
  if (!real || real !== claimed) {
    throw new AppError('validation', 'This file does not look like a valid PDF, DOC or DOCX.', 'cv_type_mismatch');
  }
  return { bytes, ext: real };
}

export async function listMyCvs(): Promise<CvInfo[]> {
  try {
    const uid = await requireUser();
    const supabase = getSupabase();
    const [versions, current] = await Promise.all([
      supabase
        .from('cv_versions')
        .select('id, original_name, size_bytes, created_at')
        .eq('freelancer_id', uid)
        .is('hidden_at', null)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase.from('freelancer_private').select('current_cv_version_id').eq('freelancer_id', uid).maybeSingle(),
    ]);
    if (versions.error) throw versions.error;
    if (current.error) throw current.error;
    const currentId = current.data?.current_cv_version_id ?? null;
    return (versions.data ?? []).map((v) => ({
      id: v.id,
      originalName: v.original_name ?? 'CV',
      sizeBytes: v.size_bytes,
      createdAt: v.created_at,
      isCurrent: v.id === currentId,
    }));
  } catch (e) {
    logSafe('cv.list', e);
    throw toAppError(e);
  }
}

/** Steps 1-2: validate and register. The returned handle can be re-used to retry the upload. */
export async function registerCv(file: PickedFile): Promise<{ pending: PendingCv; bytes: ArrayBuffer }> {
  try {
    const uid = await requireUser();
    const { bytes, ext } = await inspect(file);
    const path = `${uid}/${Crypto.randomUUID()}.${ext}`;
    const { data, error } = await getSupabase()
      .from('cv_versions')
      .insert({
        freelancer_id: uid,
        storage_path: path,
        mime_type: CV_TYPES[ext],
        size_bytes: bytes.byteLength,
        original_name: file.name.slice(0, 200),
      })
      .select('id')
      .single();
    if (error) throw error;
    return { pending: { id: data.id, path, ext }, bytes };
  } catch (e) {
    logSafe('cv.register', e);
    throw toAppError(e);
  }
}

/** Step 3 (retry-safe): upload to the registered path. Never overwrites an existing object. */
export async function uploadRegisteredCv(pending: PendingCv, bytes: ArrayBuffer): Promise<void> {
  try {
    const { error } = await getSupabase().storage.from('cvs').upload(pending.path, bytes, {
      contentType: CV_TYPES[pending.ext],
      upsert: false,
    });
    if (error) {
      // A repeated attempt after a lost response finds the object already there.
      if (/already exists|duplicate/i.test(error.message)) return;
      throw error;
    }
  } catch (e) {
    logSafe('cv.upload', e);
    const err = toAppError(e);
    throw err.kind === 'unknown' ? new AppError('network', 'The upload did not finish. Check your connection and try again.', 'cv_upload_failed') : err;
  }
}

/** Step 4: make a registered, uploaded CV the one used for new applications. */
export async function setCurrentCv(cvId: string): Promise<void> {
  if (!isUuid(cvId)) throw new AppError('validation', 'That CV could not be found.', 'bad_id');
  try {
    const uid = await requireUser();
    const { error } = await getSupabase().from('freelancer_private').update({ current_cv_version_id: cvId }).eq('freelancer_id', uid);
    if (error) throw error;
  } catch (e) {
    logSafe('cv.setCurrent', e);
    throw toAppError(e);
  }
}

/** Abandon a registered CV whose upload never succeeded (hides the orphan record). */
export async function discardCv(cvId: string): Promise<void> {
  if (!isUuid(cvId)) return;
  try {
    await getSupabase().from('cv_versions').update({ hidden_at: new Date().toISOString() }).eq('id', cvId);
  } catch (e) {
    logSafe('cv.discard', e);
  }
}

/**
 * Short-lived link (60 s) to preview/download the caller's OWN CV. Storage policy
 * additionally restricts reads to the owner (or a company that received it in an
 * application). The URL is used immediately and never stored or logged.
 */
export async function getCvSignedUrl(cvId: string): Promise<string> {
  if (!isUuid(cvId)) throw new AppError('validation', 'That CV could not be found.', 'bad_id');
  try {
    const supabase = getSupabase();
    const row = await supabase.from('cv_versions').select('storage_path').eq('id', cvId).maybeSingle();
    if (row.error) throw row.error;
    if (!row.data) throw new AppError('not_found', 'That CV could not be found.', 'cv_missing');
    const { data, error } = await supabase.storage.from('cvs').createSignedUrl(row.data.storage_path, 60);
    if (error || !data?.signedUrl) throw error ?? new AppError('not_found', 'That CV could not be opened.', 'cv_missing');
    return data.signedUrl;
  } catch (e) {
    logSafe('cv.signedUrl', e);
    throw toAppError(e);
  }
}
