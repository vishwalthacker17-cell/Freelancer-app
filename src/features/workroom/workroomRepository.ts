// Project workroom data access. Authorisation lives in the database: every read function raises `not_found` unless
// the caller is the hired freelancer or the owning company, writes go through row-level security, guards and
// reviewed functions, and files live in PRIVATE buckets. Signed links last 60 seconds, are used immediately and are
// never stored, logged or shown. Nothing here logs file names, paths, task text or comments.
import * as Crypto from 'expo-crypto';

import {
  FILE_MAX_BYTES, FILE_TYPES, extOf, matchesContent, parseActivityPage, parseComments, parseDeliverables, parseFiles, parseMilestones, parseOverview, parseTasks,
  rupeesToPaise, validateFileMeta,
  parseMessagePage, parseVersionDetail, safeFileName, validateMessage, type MessagePage, type Comment, type Deliverable, type DeliverableDraft, type VersionDetail, type MilestoneDraft, type MilestoneStatus, type Overview, type Milestone, type ProjectFile, type ProjectState, type Task, type TaskDraft, type TaskStatus,
  type ActivityItem, type ProjectListItem, parseProjectList, sortProjects,
} from './workroomModel';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { getCurrentUserId } from '@/lib/supabase/session';
import { isUuid } from '@/lib/validation';

const need = (id: string, what = 'project'): void => {
  if (!isUuid(id)) throw new AppError('not_found', `We could not find that ${what}.`, 'bad_id');
};
const user = async (): Promise<string> => {
  const uid = await getCurrentUserId();
  if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
  return uid;
};
/** One place to turn failures into safe messages and log only a tag. */
async function guard<T>(tag: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe(tag, e);
    const err = toAppError(e);
    if (/project is closed|read-only|project_closed/i.test(err.code ?? '') || /read-only|closed/i.test((e as { message?: string })?.message ?? '')) {
      throw new AppError('conflict', 'This project is closed, so it can no longer be changed.', 'project_closed');
    }
    throw err;
  }
}

// ---- overview and state ---------------------------------------------------------------------------------------------------------
export const getOverview = (projectId: string): Promise<Overview> => {
  need(projectId);
  return guard('workroom.overview', async () => {
    const { data, error } = await getSupabase().rpc('get_project_overview', { p_project: projectId });
    if (error) throw error;
    const parsed = parseOverview(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that project.', 'bad_response');
    return parsed;
  });
};

/** Company only (the database refuses anyone else and invalid moves). The caller must show a confirmation first. */
export const setProjectState = (projectId: string, to: ProjectState, reason?: string): Promise<void> => {
  need(projectId);
  return guard('workroom.setState', async () => {
    const { error } = await getSupabase().rpc('set_project_state', { p_project_id: projectId, p_to: to as never, ...(reason?.trim() ? { p_reason: reason.trim().slice(0, 500) } : {}) });
    if (error) throw error;
  });
};

export const updateProjectDates = (projectId: string, start: string | null, due: string | null): Promise<void> => {
  need(projectId);
  return guard('workroom.dates', async () => {
    const { error } = await getSupabase().rpc('update_project_dates', { p_project: projectId, p_start: start as never, p_due: due as never });
    if (error) throw error;
  });
};

// ---- tasks ---------------------------------------------------------------------------------------------------------------------------
export const listTasks = (projectId: string): Promise<Task[]> => {
  need(projectId);
  return guard('workroom.tasks', async () => {
    const { data, error } = await getSupabase().rpc('list_project_tasks', { p_project: projectId });
    if (error) throw error;
    return parseTasks(data);
  });
};

export const createTask = (projectId: string, d: TaskDraft): Promise<void> => {
  need(projectId);
  return guard('workroom.task.create', async () => {
    const uid = await user();
    const { error } = await getSupabase().from('project_tasks').insert({
      project_id: projectId, title: d.title.trim(), description: d.description.trim() || null, assignee_id: d.assigneeId || null,
      due_date: d.dueDate || null, priority: d.priority, milestone_id: d.milestoneId || null, created_by: uid,
    });
    if (error) throw error;
  });
};

export const updateTask = (taskId: string, d: TaskDraft): Promise<void> => {
  need(taskId, 'task');
  return guard('workroom.task.update', async () => {
    const { error } = await getSupabase().from('project_tasks').update({
      title: d.title.trim(), description: d.description.trim() || null, assignee_id: d.assigneeId || null,
      due_date: d.dueDate || null, priority: d.priority, milestone_id: d.milestoneId || null,
    }).eq('id', taskId);
    if (error) throw error;
  });
};

export const setTaskStatus = (taskId: string, status: TaskStatus): Promise<void> => {
  need(taskId, 'task');
  return guard('workroom.task.status', async () => {
    const { error } = await getSupabase().from('project_tasks').update({ status }).eq('id', taskId);
    if (error) throw error;
  });
};

export const deleteTask = (taskId: string): Promise<void> => {
  need(taskId, 'task');
  return guard('workroom.task.delete', async () => {
    const { error } = await getSupabase().from('project_tasks').delete().eq('id', taskId);
    if (error) throw error;
  });
};

export const listComments = (taskId: string): Promise<Comment[]> => {
  need(taskId, 'task');
  return guard('workroom.comments', async () => {
    const { data, error } = await getSupabase().rpc('list_task_comments', { p_task: taskId });
    if (error) throw error;
    return parseComments(data);
  });
};

export const addComment = (taskId: string, body: string): Promise<void> => {
  need(taskId, 'task');
  const text = body.trim();
  if (!text) throw new AppError('validation', 'Write a comment first.', 'comment_empty');
  if (text.length > 2000) throw new AppError('validation', 'Comments can be up to 2000 characters.', 'comment_length');
  return guard('workroom.comment.add', async () => {
    const { error } = await getSupabase().rpc('add_task_comment', { p_task: taskId, p_body: text });
    if (error) throw error;
  });
};

// ---- milestones -----------------------------------------------------------------------------------------------------------------------
export const listMilestones = (projectId: string): Promise<Milestone[]> => {
  need(projectId);
  return guard('workroom.milestones', async () => {
    const { data, error } = await getSupabase().rpc('list_project_milestones', { p_project: projectId });
    if (error) throw error;
    return parseMilestones(data);
  });
};

export const createMilestone = (projectId: string, d: MilestoneDraft): Promise<void> => {
  need(projectId);
  const paise = rupeesToPaise(d.amountRupees);
  if (paise === undefined) throw new AppError('validation', 'Enter a positive amount in rupees, or leave it empty.', 'amount');
  return guard('workroom.milestone.create', async () => {
    const uid = await user();
    const { error } = await getSupabase().from('project_milestones').insert({
      project_id: projectId, title: d.title.trim(), expected_output: d.expectedOutput.trim() || null, due_date: d.dueDate || null,
      amount_paise: paise, terms_note: d.termsNote.trim() || null, created_by: uid,
    });
    if (error) throw error;
  });
};

export const updateMilestone = (id: string, d: MilestoneDraft): Promise<void> => {
  need(id, 'milestone');
  const paise = rupeesToPaise(d.amountRupees);
  if (paise === undefined) throw new AppError('validation', 'Enter a positive amount in rupees, or leave it empty.', 'amount');
  return guard('workroom.milestone.update', async () => {
    const { error } = await getSupabase().from('project_milestones').update({
      title: d.title.trim(), expected_output: d.expectedOutput.trim() || null, due_date: d.dueDate || null, amount_paise: paise, terms_note: d.termsNote.trim() || null,
    }).eq('id', id);
    if (error) throw error;
  });
};

export const setMilestoneStatus = (id: string, status: MilestoneStatus): Promise<void> => {
  need(id, 'milestone');
  return guard('workroom.milestone.status', async () => {
    const { error } = await getSupabase().from('project_milestones').update({ status }).eq('id', id);
    if (error) throw error;
  });
};

export const deleteMilestone = (id: string): Promise<void> => {
  need(id, 'milestone');
  return guard('workroom.milestone.delete', async () => {
    const { error } = await getSupabase().from('project_milestones').delete().eq('id', id);
    if (error) throw error;
  });
};

// ---- files ---------------------------------------------------------------------------------------------------------------------------
export type PickedFile = { uri: string; name: string; size: number | null; webFile?: Blob };
/** A file whose row exists but whose bytes may not have been uploaded yet (kept so the upload can be retried). */
export type PendingFile = { id: string; path: string; bucket: 'project-files' | 'deliverables'; mime: string };

export const listFiles = (projectId: string): Promise<ProjectFile[]> => {
  need(projectId);
  return guard('workroom.files', async () => {
    const { data, error } = await getSupabase().rpc('list_project_files', { p_project: projectId });
    if (error) throw error;
    return parseFiles(data);
  });
};

async function readBytes(f: PickedFile): Promise<ArrayBuffer> {
  if (f.webFile) return f.webFile.arrayBuffer();
  return (await fetch(f.uri)).arrayBuffer();
}

/** Steps 1-2: validate (name, size, real content type) and register. The handle can be reused to retry the upload. */
export async function registerFile(
  projectId: string,
  file: PickedFile,
  opts: { bucket?: 'project-files' | 'deliverables'; taskId?: string; milestoneId?: string; versionLabel?: string } = {},
): Promise<{ pending: PendingFile; bytes: ArrayBuffer }> {
  need(projectId);
  const problem = validateFileMeta(file);
  if (problem) throw new AppError('validation', problem, 'file_invalid');
  const bytes = await readBytes(file);
  if (bytes.byteLength === 0) throw new AppError('validation', 'That file is empty.', 'file_empty');
  if (bytes.byteLength > FILE_MAX_BYTES) throw new AppError('validation', 'That file is too large. The maximum size is 25 MB.', 'file_too_large');
  const ext = extOf(file.name);
  if (!matchesContent(ext, new Uint8Array(bytes.slice(0, 16)))) {
    throw new AppError('validation', 'This file does not look like a real file of the type its name says.', 'file_type_mismatch');
  }
  const bucket = opts.bucket ?? 'project-files';
  const mime = FILE_TYPES[ext]!;
  const path = `${projectId}/${Crypto.randomUUID()}.${ext}`; // random name: nothing from the user's file name is in the path
  return guard('workroom.file.register', async () => {
    const uid = await user();
    const { data, error } = await getSupabase().from('project_files').insert({
      project_id: projectId, uploader_id: uid, storage_bucket: bucket, storage_path: path, original_name: safeFileName(file.name), mime_type: mime,
      size_bytes: bytes.byteLength, task_id: opts.taskId || null, milestone_id: opts.milestoneId || null, version_label: opts.versionLabel?.trim().slice(0, 40) || null,
    }).select('id').single();
    if (error) throw error;
    return { pending: { id: data.id, path, bucket, mime }, bytes };
  });
}

/** Step 3 (retry-safe): upload to the registered path. Never overwrites. */
export async function uploadRegistered(p: PendingFile, bytes: ArrayBuffer): Promise<void> {
  try {
    const { error } = await getSupabase().storage.from(p.bucket).upload(p.path, bytes, { contentType: p.mime, upsert: false });
    if (error) {
      if (/already exists|duplicate/i.test(error.message)) return; // a lost response on an earlier attempt
      throw error;
    }
  } catch (e) {
    logSafe('workroom.file.upload', e);
    const err = toAppError(e);
    throw err.kind === 'unknown' || err.kind === 'network'
      ? new AppError('network', 'The upload did not finish. Check your connection and try again.', 'upload_failed')
      : err;
  }
}

/** Abandon a registered file whose upload never succeeded (soft-removes the orphan record). */
export async function discardFile(id: string): Promise<void> {
  if (!isUuid(id)) return;
  try {
    await getSupabase().from('project_files').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  } catch (e) {
    logSafe('workroom.file.discard', e);
  }
}

export const removeFile = (id: string): Promise<void> => {
  need(id, 'file');
  return guard('workroom.file.remove', async () => {
    const { error } = await getSupabase().from('project_files').update({ deleted_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
  });
};

/** 60-second signed link; Storage re-checks project membership. Used immediately, never stored. */
export async function getFileUrl(bucket: 'project-files' | 'deliverables', ref: string): Promise<string> {
  if (!ref) throw new AppError('not_found', 'That file is not available to you.', 'no_ref');
  try {
    const { data, error } = await getSupabase().storage.from(bucket).createSignedUrl(ref, 60);
    if (error || !data?.signedUrl) throw error ?? new AppError('not_found', 'That file could not be opened.', 'file_missing');
    return data.signedUrl;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('workroom.file.url', e); // never logs the reference
    throw toAppError(e);
  }
}

// ---- deliverables ---------------------------------------------------------------------------------------------------------------------
export const listDeliverables = (projectId: string): Promise<Deliverable[]> => {
  need(projectId);
  return guard('workroom.deliverables', async () => {
    const { data, error } = await getSupabase().rpc('list_project_deliverables', { p_project: projectId });
    if (error) throw error;
    return parseDeliverables(data);
  });
};

export const createDeliverable = (projectId: string, d: DeliverableDraft): Promise<void> => {
  need(projectId);
  return guard('workroom.deliverable.create', async () => {
    const uid = await user();
    const { error } = await getSupabase().from('deliverables').insert({
      project_id: projectId, title: d.title.trim(), description: d.description.trim() || null, acceptance_criteria: d.acceptance.trim() || null,
      expected_format: d.expectedFormat.trim() || null, due_date: d.dueDate || null, milestone_id: d.milestoneId || null, task_id: d.taskId || null, created_by: uid,
    });
    if (error) throw error;
  });
};

/** Company only. Changes the agreed deliverable and records who changed it and why (the freelancer can see this). */
export const updateDeliverable = (id: string, d: DeliverableDraft): Promise<void> => {
  need(id, 'deliverable');
  return guard('workroom.deliverable.update', async () => {
    const { error } = await getSupabase().rpc('update_deliverable', {
      p_id: id, p_title: d.title.trim(), p_description: d.description.trim(), p_acceptance: d.acceptance.trim(), p_expected_format: d.expectedFormat.trim(),
      p_due: (d.dueDate || null) as never, p_milestone: (d.milestoneId || null) as never, p_task: (d.taskId || null) as never, p_reason: d.reason.trim(),
    });
    if (error) throw error;
  });
};

export const getDeliverableVersion = (versionId: string): Promise<VersionDetail> => {
  need(versionId, 'version');
  return guard('workroom.version', async () => {
    const { data, error } = await getSupabase().rpc('get_deliverable_version', { p_version_id: versionId });
    if (error) throw error;
    const parsed = parseVersionDetail(data);
    if (!parsed) throw new AppError('not_found', 'We could not find that version.', 'bad_response');
    return parsed;
  });
};

export const submitDeliverableLink = (deliverableId: string, url: string, note: string): Promise<void> => {
  need(deliverableId, 'deliverable');
  return guard('workroom.deliverable.submitLink', async () => {
    const { error } = await getSupabase().rpc('submit_deliverable', { p_deliverable_id: deliverableId, p_kind: 'link', p_external_url: url.trim(), ...(note.trim() ? { p_note: note.trim() } : {}) });
    if (error) throw error;
  });
};

export const submitDeliverableFile = (deliverableId: string, fileId: string, note: string): Promise<void> => {
  need(deliverableId, 'deliverable');
  need(fileId, 'file');
  return guard('workroom.deliverable.submitFile', async () => {
    const { error } = await getSupabase().rpc('submit_deliverable', { p_deliverable_id: deliverableId, p_kind: 'file', p_file_id: fileId, ...(note.trim() ? { p_note: note.trim() } : {}) });
    if (error) throw error;
  });
};

export const reviewDeliverable = (versionId: string, decision: 'approved' | 'changes_requested', feedback: string): Promise<void> => {
  need(versionId, 'version');
  return guard('workroom.deliverable.review', async () => {
    const { error } = await getSupabase().rpc('review_deliverable', { p_version_id: versionId, p_decision: decision, ...(feedback.trim() ? { p_feedback: feedback.trim() } : {}) });
    if (error) throw error;
  });
};

// ---- discussion ---------------------------------------------------------------------------------------------------------------------
export type MessageScope = { taskId?: string; deliverableId?: string };

/** One page, newest first on the server. `before` is the oldest message already shown (keyset pagination). */
export const listMessages = (projectId: string, scope: MessageScope = {}, before?: { at: string; id: string }): Promise<MessagePage> => {
  need(projectId);
  return guard('workroom.messages', async () => {
    const { data, error } = await getSupabase().rpc('list_project_messages', {
      p_project: projectId, p_limit: 30,
      ...(scope.taskId ? { p_task: scope.taskId } : {}), ...(scope.deliverableId ? { p_deliverable: scope.deliverableId } : {}),
      ...(before ? { p_before_at: before.at, p_before_id: before.id } : {}),
    });
    if (error) throw error;
    return parseMessagePage(data);
  });
};

/** `clientId` makes a retry of the same send safe: the server returns the first message instead of posting twice. */
export const sendMessage = (projectId: string, body: string, scope: MessageScope, clientId: string): Promise<void> => {
  need(projectId);
  const problem = validateMessage(body);
  if (problem) throw new AppError('validation', problem, 'message_invalid');
  return guard('workroom.message.send', async () => {
    const { error } = await getSupabase().rpc('send_project_message', {
      p_project: projectId, p_body: body.trim(), p_client_id: clientId,
      ...(scope.taskId ? { p_task: scope.taskId } : {}), ...(scope.deliverableId ? { p_deliverable: scope.deliverableId } : {}),
    });
    if (error) throw error;
  });
};

export const newClientId = (): string => Crypto.randomUUID();

export const editMessage = (id: string, body: string): Promise<void> => {
  need(id, 'message');
  const problem = validateMessage(body);
  if (problem) throw new AppError('validation', problem, 'message_invalid');
  return guard('workroom.message.edit', async () => {
    const { error } = await getSupabase().rpc('edit_project_message', { p_id: id, p_body: body.trim() });
    if (error) throw error;
  });
};

export const deleteMessage = (id: string): Promise<void> => {
  need(id, 'message');
  return guard('workroom.message.delete', async () => {
    const { error } = await getSupabase().rpc('delete_project_message', { p_id: id });
    if (error) throw error;
  });
};

// ---- activity ---------------------------------------------------------------------------------------------------------------------------
export const listActivity = (projectId: string, offset = 0): Promise<{ items: ActivityItem[]; hasMore: boolean }> => {
  need(projectId);
  return guard('workroom.activity', async () => {
    const { data, error } = await getSupabase().rpc('list_project_activity', { p_project: projectId, p_limit: 50, p_offset: Math.max(0, Math.trunc(offset)) });
    if (error) throw error;
    return parseActivityPage(data);
  });
};

/**
 * The caller's projects for the Projects page. A plain read of `projects`: the database's projects_select policy returns
 * only projects where the caller is the hired freelancer or the owning company, so no filter is trusted from the client.
 */
export async function listMyProjects(): Promise<ProjectListItem[]> {
  try {
    const { data, error } = await getSupabase()
      .from('projects')
      .select('id, title, state, start_date, due_date, created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return sortProjects(parseProjectList(data));
  } catch (e) {
    logSafe('workroom.projects', e);
    throw toAppError(e);
  }
}
