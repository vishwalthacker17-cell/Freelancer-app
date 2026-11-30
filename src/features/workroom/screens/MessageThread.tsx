import { useEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';

import { useAction, wr } from './WorkroomParts';
import { deleteMessage, editMessage, listMessages, newClientId, sendMessage, type MessageScope } from '../workroomRepository';
import { MESSAGE_MAX, POLL_MS, mergeMessages, validateMessage, type Message, type OutboxItem } from '../workroomModel';
import { Banner, Button, Card, ErrorState, LoadingState, TextField } from '@/components';
import { toAppError, type AppError } from '@/lib/errors';

const when = (at: string) => `${at.slice(0, 16).replace('T', ' ')} UTC`;

/**
 * Plain-text discussion for ONE project (members only; the database refuses everyone else). With a task or
 * deliverable scope it shows only that item's comments. New messages arrive by a 15-second refresh while the
 * screen is open (no Realtime subscription to maintain). A failed send stays on screen with Retry; a retry reuses
 * the same client id, so the server never posts it twice.
 */
export function MessageThread({ projectId, scope = {}, writable, showItem = false }: { projectId: string; scope?: MessageScope; writable: boolean; showItem?: boolean }) {
  const { taskId, deliverableId } = scope;
  const [items, setItems] = useState<Message[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offline, setOffline] = useState(false);
  const [tick, setTick] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const loadedOnce = useRef(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  useEffect(() => {
    let alive = true;
    listMessages(projectId, { taskId, deliverableId })
      .then((page) => {
        if (!alive) return;
        setItems((cur) => mergeMessages(cur, page.items));
        if (!loadedOnce.current) setHasMore(page.hasMore);
        loadedOnce.current = true;
        setStatus('ready');
        setOffline(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        if (loadedOnce.current) setOffline(true); // keep showing what we have and keep trying
        else {
          setLoadError(toAppError(e));
          setStatus('error');
        }
      });
    return () => {
      alive = false;
    };
  }, [projectId, taskId, deliverableId, tick]);

  useEffect(() => {
    const id = setInterval(() => {
      if (AppState.currentState === 'active') setTick((t) => t + 1);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const loadEarlier = async () => {
    const oldest = items[0];
    if (!oldest || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await listMessages(projectId, { taskId, deliverableId }, { at: oldest.at, id: oldest.id });
      if (!mounted.current) return;
      setItems((cur) => mergeMessages(cur, page.items));
      setHasMore(page.hasMore);
    } catch (e) {
      if (mounted.current) setMoreError(toAppError(e).message);
    } finally {
      if (mounted.current) setLoadingMore(false);
    }
  };

  const send = async (clientId: string, body: string) => {
    setOutbox((o) => o.map((x) => (x.clientId === clientId ? { ...x, state: 'sending', error: '' } : x)));
    try {
      await sendMessage(projectId, body, { taskId, deliverableId }, clientId);
      if (!mounted.current) return;
      setOutbox((o) => o.filter((x) => x.clientId !== clientId));
      setTick((t) => t + 1);
    } catch (e) {
      if (mounted.current) setOutbox((o) => o.map((x) => (x.clientId === clientId ? { ...x, state: 'failed', error: toAppError(e).message } : x)));
    }
  };
  const submit = () => {
    const p = validateMessage(draft);
    setProblem(p);
    if (p) return;
    const clientId = newClientId();
    const body = draft.trim();
    setOutbox((o) => [...o, { clientId, body, state: 'sending', error: '' }]);
    setDraft('');
    void send(clientId, body);
  };

  if (status === 'loading') return <LoadingState label="Loading messages" />;
  if (status === 'error') {
    return <ErrorState kind={loadError?.kind ?? 'unknown'} onRetry={() => { setStatus('loading'); setTick((t) => t + 1); }} />;
  }
  return (
    <View style={wr.block}>
      {offline ? <Banner tone="error">We cannot reach the server. What you see may be out of date. We will keep trying, or refresh now.</Banner> : null}
      {offline ? <Button label="Refresh now" variant="secondary" onPress={() => setTick((t) => t + 1)} /> : null}
      {hasMore ? <Button label="Load earlier messages" variant="secondary" loading={loadingMore} onPress={loadEarlier} /> : null}
      {moreError ? <Banner tone="error">{moreError}</Banner> : null}
      {items.length === 0 && outbox.length === 0 ? <Text style={wr.small}>{taskId || deliverableId ? 'No comments yet.' : 'No messages yet. Say hello to start the conversation.'}</Text> : null}
      {items.map((m) => <MessageRow key={m.id} m={m} writable={writable} showItem={showItem} onChanged={() => setTick((t) => t + 1)} />)}
      {outbox.map((x) => (
        <Card key={x.clientId}>
          <Text style={wr.text}>{x.body}</Text>
          <Text style={wr.small}>{x.state === 'sending' ? 'Sending…' : 'Not sent'}</Text>
          {x.state === 'failed' ? (
            <>
              <Banner tone="error">{x.error}</Banner>
              <View style={wr.row}>
                <Button label="Retry send" onPress={() => void send(x.clientId, x.body)} />
                <Button label="Discard" variant="secondary" onPress={() => setOutbox((o) => o.filter((y) => y.clientId !== x.clientId))} />
              </View>
            </>
          ) : null}
        </Card>
      ))}
      {writable ? (
        <View style={wr.block}>
          <TextField label={taskId || deliverableId ? 'Add a comment' : 'Write a message'} value={draft} onChangeText={(v) => { setDraft(v); if (problem) setProblem(null); }} multiline maxLength={MESSAGE_MAX} helper={`${draft.length}/${MESSAGE_MAX} · plain text, visible only to the people in this project`} error={problem ?? undefined} />
          <Button label="Send" onPress={submit} disabled={!draft.trim()} />
        </View>
      ) : (
        <Text style={wr.small}>This project is closed, so the discussion is read-only.</Text>
      )}
    </View>
  );
}

function MessageRow({ m, writable, showItem, onChanged }: { m: Message; writable: boolean; showItem: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.body);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  return (
    <Card>
      <View style={wr.row}>
        <Text style={wr.bold}>{m.isMe ? 'You' : m.author}</Text>
        <Text style={wr.small}>{when(m.at)}</Text>
        {m.editedAt && !m.deleted ? <Text style={wr.small}>(edited)</Text> : null}
      </View>
      {showItem && (m.task || m.deliverable) ? <Text style={wr.small}>{m.task ? `On task: ${m.task.title}` : `On deliverable: ${m.deliverable!.title}`}</Text> : null}
      {m.deleted ? <Text style={wr.small}>This message was deleted.</Text> : editing ? (
        <>
          <TextField label="Edit your message" value={text} onChangeText={setText} multiline maxLength={MESSAGE_MAX} error={problem ?? undefined} />
          <View style={wr.row}>
            <Button label="Save" loading={busy} onPress={async () => { const p = validateMessage(text); setProblem(p); if (p) return; if (await run(async () => { await editMessage(m.id, text); })) { setEditing(false); onChanged(); } }} />
            <Button label="Cancel" variant="secondary" onPress={() => { setEditing(false); setText(m.body); setProblem(null); }} />
          </View>
        </>
      ) : (
        <Text style={wr.text}>{m.body}</Text>
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {m.isMe && writable && !m.deleted && !editing ? (
        <View style={wr.row}>
          <Button label="Edit" variant="secondary" accessibilityLabel={`Edit your message from ${when(m.at)}`} onPress={() => { setText(m.body); setEditing(true); }} />
          {confirmDelete ? (
            <>
              <Button label="Confirm: delete message" variant="danger" loading={busy} onPress={async () => { if (await run(() => deleteMessage(m.id))) { setConfirmDelete(false); onChanged(); } }} />
              <Button label="Keep" variant="secondary" onPress={() => setConfirmDelete(false)} />
            </>
          ) : (
            <Button label="Delete" variant="secondary" accessibilityLabel={`Delete your message from ${when(m.at)}`} onPress={() => setConfirmDelete(true)} />
          )}
        </View>
      ) : null}
    </Card>
  );
}
