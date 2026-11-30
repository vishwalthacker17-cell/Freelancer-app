import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';

import { SectionFrame, VisibilityField, useMountedRef } from './ProfileParts';
import { StepError, StepLoading } from './StepFrame';
import {
  EMPTY_PORTFOLIO,
  addMedia,
  getMediaUrl,
  getPortfolioItem,
  removeMedia,
  savePortfolioItem,
  type MediaInfo,
  type PortfolioItem,
} from '../portfolioRepository';
import { listMySkillDetails, type SkillDetail } from '../skillDetailsRepository';
import { MAX_MEDIA_PER_ITEM, validatePortfolioItem, type Errors, type PortfolioField, type PortfolioInput } from '../validation';
import { Banner, Button, Card, Checkbox, ChipSelect, TextField } from '@/components';
import { AppError, toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

const LIST = '/freelancer/accounts/portfolio';

export function PortfolioEditor({ itemId }: { itemId: string }) {
  const isNew = itemId === 'new';
  const load = useAsync(async () => ({ item: isNew ? null : await getPortfolioItem(itemId), skills: await listMySkillDetails() }));
  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  if (!isNew && !load.data.item) {
    return (
      <SectionFrame title="Project not found" backTo={LIST} backLabel="Back to portfolio">
        <Banner tone="info">We could not find that project. It may have been deleted.</Banner>
      </SectionFrame>
    );
  }
  return <EditorForm key={load.data.item?.id ?? 'new'} item={load.data.item} skills={load.data.skills} reload={load.reload} />;
}

function EditorForm({ item, skills, reload }: { item: PortfolioItem | null; skills: SkillDetail[]; reload: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState<PortfolioInput>(item ?? EMPTY_PORTFOLIO);
  const [errors, setErrors] = useState<Errors<PortfolioField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // `?saved=1` after the first save of a new sample (the page reopens in edit mode), so the save is confirmed.
  const justCreated = useLocalSearchParams<{ saved?: string }>().saved === '1';
  const [saved, setSaved] = useState(item !== null && justCreated);
  const [busy, setBusy] = useState(false);
  // New work samples start with the few essential fields; the optional details open on request (or when one has an error).
  const [more, setMore] = useState(item !== null);
  const OPTIONAL: PortfolioField[] = ['problemBrief', 'deliverables', 'tools', 'periodStart', 'periodEnd', 'outcome', 'outcomeConfirmed'];
  const showMore = more || OPTIONAL.some((k) => errors[k]);
  const mounted = useMountedRef();
  const set = (patch: Partial<PortfolioInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setSaved(false);
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(patch)) delete next[k as PortfolioField];
      return next;
    });
  };

  const save = async () => {
    if (busy) return;
    setFormError(null);
    const found = validatePortfolioItem(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const id = await savePortfolioItem(item?.id ?? null, form);
      if (!item) router.replace(`${LIST}/${id}?saved=1` as never); // now files can be added
      else {
        if (mounted.current) setSaved(true);
        reload();
      }
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const toggleSkill = (id: string) => set({ skillIds: form.skillIds.includes(id) ? form.skillIds.filter((s) => s !== id) : [...form.skillIds, id] });

  return (
    <SectionFrame
      title={item ? 'Edit work sample' : 'Add work sample'}
      subtitle="A work sample is freelancer supplied: write only what is true. Fields marked * are required."
      backTo={LIST}
      backLabel="Back to portfolio"
    >
      <Card>
        <Banner tone="info">
          This will be labelled “Portfolio work sample · Freelancer supplied”. The marketplace does not verify it. If it involves a confidential client, describe it generically, tick “redacted”, or keep it private.
        </Banner>
        <TextField label="Project title" required value={form.title} onChangeText={(v) => set({ title: v })} maxLength={120} error={errors.title} />
        <TextField label="Short description" required value={form.summary} onChangeText={(v) => set({ summary: v })} multiline maxLength={2000} error={errors.summary} />
        <TextField
          label="Your exact role and contribution"
          required
          value={form.contributionRole}
          onChangeText={(v) => set({ contributionRole: v })}
          maxLength={200}
          helper="For example “Designed the screens; a developer built them”. Say what you did, not what the team did."
          error={errors.contributionRole}
        />
        <TextField
          label="Link to the work (optional)"
          value={form.publicUrl}
          onChangeText={(v) => set({ publicUrl: v })}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://"
          maxLength={300}
          helper="A live page, repository or video link. Videos are shared as links, not uploaded. You can attach images or a PDF after saving."
          error={errors.publicUrl}
        />
        {showMore ? (
          <>
            <TextField label="The problem or brief (optional)" value={form.problemBrief} onChangeText={(v) => set({ problemBrief: v })} multiline maxLength={2000} error={errors.problemBrief} />
            <TextField label="What you delivered (optional)" value={form.deliverables} onChangeText={(v) => set({ deliverables: v })} multiline maxLength={2000} error={errors.deliverables} />
            {skills.length ? (
              <ChipSelect<string>
                label="Skills used (from your skills)"
                options={skills.map((s) => ({ value: s.skillId, label: s.name }))}
                selected={form.skillIds}
                onToggle={toggleSkill}
              />
            ) : (
              <Text style={styles.small}>Add skills to your profile to tag them here.</Text>
            )}
            <TextField label="Tools used (optional)" value={form.tools} onChangeText={(v) => set({ tools: v })} helper="Separate with commas, for example Figma, Notion." error={errors.tools} />
            <TextField label="Period start (optional)" value={form.periodStart} onChangeText={(v) => set({ periodStart: v })} placeholder="YYYY-MM" maxLength={7} error={errors.periodStart} />
            <TextField label="Period end (optional)" value={form.periodEnd} onChangeText={(v) => set({ periodEnd: v })} placeholder="YYYY-MM" maxLength={7} error={errors.periodEnd} />
            <TextField
              label="Outcome or impact (optional)"
              value={form.outcome}
              onChangeText={(v) => set({ outcome: v })}
              multiline
              maxLength={1000}
              helper="Only add a result you can back up. Please do not invent numbers or claims."
              error={errors.outcome}
            />
            {form.outcome.trim() ? (
              <Checkbox label="I can substantiate this result if asked." checked={form.outcomeConfirmed} onChange={(v) => set({ outcomeConfirmed: v })} error={errors.outcomeConfirmed} />
            ) : null}
          </>
        ) : (
          <Button label="Add more details (optional)" variant="ghost" onPress={() => setMore(true)} />
        )}
        <Checkbox label="Client details are redacted or generalised in this description." checked={form.isRedacted} onChange={(v) => set({ isRedacted: v })} />
        <VisibilityField label="Who can see this project" value={form.visibility} onChange={(visibility) => set({ visibility })} />
        {/* Usability test (Prompt 32): a private-by-default sample was silently left out of applications. Say so where it is chosen. */}
        {form.visibility === 'private' ? (
          <Banner tone="info">Only you can see this work sample. Companies will not see it, even when you apply. Choose “Companies I apply to” to include it with your applications.</Banner>
        ) : null}
        {saved ? <Banner tone="success">{form.visibility === 'private' ? 'Saved. It is private for now.' : 'Saved.'}</Banner> : null}
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label={item ? 'Save changes' : 'Save work sample'} onPress={save} loading={busy} />
      </Card>

      {item ? <MediaSection item={item} reload={reload} /> : <Text style={styles.small}>Save the project first, then you can attach images or a PDF.</Text>}
    </SectionFrame>
  );
}

function MediaSection({ item, reload }: { item: PortfolioItem; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const mounted = useMountedRef();

  const add = async () => {
    if (busy) return;
    setMessage(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'], copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets[0]) return;
      const a = result.assets[0];
      setBusy(true);
      await addMedia(item.id, item.media.length, { uri: a.uri, name: a.name, size: a.size ?? null, webFile: a.file });
      reload();
    } catch (e) {
      if (mounted.current) setMessage(e instanceof AppError ? e.message : toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const remove = async (m: MediaInfo) => {
    setBusy(true);
    setMessage(null);
    try {
      await removeMedia(m);
      setConfirm(null);
      reload();
    } catch (e) {
      if (mounted.current) setMessage(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Card>
      <Text style={styles.title}>Preview files</Text>
      <Text style={styles.small}>
        {`PNG, JPG, WEBP or PDF, up to 10 MB each, at most ${MAX_MEDIA_PER_ITEM}. Files are private: they follow this project's visibility, and only people allowed to see the project can open them.`}
      </Text>
      {item.media.length === 0 ? <Text style={styles.text}>No files yet.</Text> : null}
      {item.media.map((m) => (
        <View key={m.id} style={styles.media}>
          <MediaPreview media={m} />
          {confirm === m.id ? (
            <View style={styles.row}>
              <Button label="Yes, remove" variant="danger" onPress={() => remove(m)} loading={busy} />
              <Button label="Keep" variant="secondary" onPress={() => setConfirm(null)} />
            </View>
          ) : (
            <Button label="Remove file" variant="secondary" onPress={() => setConfirm(m.id)} />
          )}
        </View>
      ))}
      {message ? <Banner tone="error">{message}</Banner> : null}
      {item.media.length < MAX_MEDIA_PER_ITEM ? <Button label="Add image or PDF" accessibilityLabel="Choose an image or PDF file to add to this work sample" variant="secondary" onPress={add} loading={busy} /> : null}
    </Card>
  );
}

/** Owner-only preview through a 60-second signed link; the storage path is never displayed. */
function MediaPreview({ media }: { media: MediaInfo }) {
  const url = useAsync(() => getMediaUrl(media.path));
  const [error, setError] = useState(false);
  if (url.status === 'loading') return <Text style={styles.small}>Loading preview…</Text>;
  if (url.status === 'error') return <Text style={styles.small}>This file could not be loaded.</Text>;
  if (media.kind === 'image' && !error) {
    return <Image source={{ uri: url.data }} accessibilityLabel="Uploaded preview image" onError={() => setError(true)} style={styles.image} resizeMode="contain" />;
  }
  return (
    <View style={styles.row}>
      <Text style={styles.text}>{media.kind === 'document' ? 'PDF document' : 'Image'}</Text>
      <Button label="Open" variant="secondary" onPress={() => void Linking.openURL(url.data)} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center' },
  media: { gap: spacing.sm },
  image: { width: '100%', height: 180, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});
