import { StyleSheet, Text, View } from 'react-native';

import type { JobCard } from '../jobModel';
import { Card, Tag } from '@/components';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

/**
 * The job card as freelancers will see it in the list: title first, employer, pay with its basis, location/type/level tags,
 * skills, deadline. Preview (from the form) and saved view (from the record) both render the same `JobCard` shape, so what you
 * preview is what is stored. Nothing here is invented (no applicant counts, urgency or badges).
 */
export function JobCardView({ card, caption }: { card: JobCard; caption?: string }) {
  const facts = [card.location, card.jobType, card.experience].filter((v) => v && v !== 'Not provided');
  return (
    <Card>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
      <Text style={styles.title}>{card.title}</Text>
      <Text style={styles.company}>{card.company}</Text>
      <Text style={styles.pay}>{card.pay}</Text>
      {facts.length ? <View style={styles.tags}>{facts.map((f) => <Tag key={f} label={f} />)}</View> : null}
      {card.skills.length ? <Text style={styles.skills}>{card.skills.slice(0, 3).join(' · ')}{card.skills.length > 3 ? ` · +${card.skills.length - 3} more` : ''}</Text> : null}
      <Text style={styles.small}>{card.deadline}</Text>
    </Card>
  );
}

export type PreviewData = {
  description: string;
  deliverables: string;
  acceptanceCriteria: string;
  revisionPolicy: string;
  required: string[];
  preferred: string[];
  tools: string[];
  startDate: string;
  duration: string;
  workingHours: string;
};

const NP = 'Not provided';

/** The detail sections in the same order and with the same headings as the freelancer's job page, so the preview matches what is published. */
export function JobPreview({ data }: { data: PreviewData }) {
  return (
    <>
      <Card>
        <Text style={styles.heading}>The work</Text>
        <Text style={styles.text}>{data.description || NP}</Text>
      </Card>
      <Card>
        <Text style={styles.heading}>Deliverables</Text>
        <Text style={styles.text}>{data.deliverables || NP}</Text>
        {data.acceptanceCriteria ? <Text style={styles.text}>{`Acceptance criteria: ${data.acceptanceCriteria}`}</Text> : null}
        {data.revisionPolicy ? <Text style={styles.text}>{`Revisions: ${data.revisionPolicy}`}</Text> : null}
      </Card>
      <Card>
        <Text style={styles.heading}>Skills</Text>
        <Text style={styles.label}>Required</Text>
        {data.required.length ? <View style={styles.tags}>{data.required.map((s) => <Tag key={s} label={s} />)}</View> : <Text style={styles.text}>{NP}</Text>}
        <Text style={styles.label}>Preferred</Text>
        {data.preferred.length ? <View style={styles.tags}>{data.preferred.map((s) => <Tag key={s} label={s} />)}</View> : <Text style={styles.text}>{NP}</Text>}
        {data.tools.length ? <Text style={styles.text}>{`Tools: ${data.tools.join(', ')}`}</Text> : null}
      </Card>
      <Card>
        <Text style={styles.heading}>Timing</Text>
        <Text style={styles.text}>{`Start date: ${data.startDate || NP}`}</Text>
        <Text style={styles.text}>{`Expected duration: ${data.duration || NP}`}</Text>
        <Text style={styles.text}>{`Working hours / time zone: ${data.workingHours || NP}`}</Text>
      </Card>
    </>
  );
}

export function PreviewLines({ lines }: { lines: [string, string][] }) {
  return (
    <View style={styles.block}>
      {lines.map(([k, v]) => (
        <Text key={k} style={styles.text}>
          <Text style={styles.bold}>{`${k}: `}</Text>
          {v || NP}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  heading: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  company: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.textMuted },
  pay: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  skills: { fontSize: fontSize.label, lineHeight: lineHeight.label, color: colors.text },
  label: { fontSize: fontSize.label, lineHeight: lineHeight.label, fontWeight: '600', color: colors.text },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  bold: { fontWeight: '700' },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  block: { gap: spacing.xs },
});