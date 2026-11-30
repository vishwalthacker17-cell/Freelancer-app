import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps } from 'react';

import { colors, iconSize } from '@/theme/tokens';

type FeatherName = ComponentProps<typeof Feather>['name'];

/**
 * Semantic icon names used across the app, mapped to one line-icon family (Feather, via @expo/vector-icons) so the
 * visual language stays consistent and a future icon change happens here only. Screens use these names, never raw
 * glyph names. Money icons are deliberately absent: the app does not process payments.
 */
const ICONS = {
  // navigation
  home: 'home', jobs: 'briefcase', applications: 'send', projects: 'folder', account: 'user', company: 'briefcase',
  post: 'plus-square', profile: 'user', notifications: 'bell', help: 'help-circle', reports: 'flag', settings: 'settings',
  signOut: 'log-out', menu: 'menu', back: 'arrow-left', forward: 'arrow-right', chevronRight: 'chevron-right',
  chevronLeft: 'chevron-left', chevronDown: 'chevron-down', external: 'external-link', more: 'more-horizontal',
  // discovery and jobs
  search: 'search', filters: 'sliders', location: 'map-pin', remote: 'globe', calendar: 'calendar', clock: 'clock',
  saved: 'bookmark', recommended: 'star', skills: 'tag', experience: 'award', portfolio: 'image', cv: 'file-text',
  // hiring
  applicants: 'users', shortlist: 'star', hire: 'check-circle', reject: 'x-circle', view: 'eye', notes: 'edit-3',
  verified: 'shield', // used ONLY with an honest label ("Demo verified (demo only)", "Verified by provider")
  // workroom
  tasks: 'check-square', milestones: 'flag', files: 'paperclip', deliverables: 'package', discussion: 'message-square',
  activity: 'activity', upload: 'upload', download: 'download', link: 'link', overview: 'grid',
  // actions and feedback
  add: 'plus', edit: 'edit-2', delete: 'trash-2', close: 'x', check: 'check', refresh: 'refresh-cw', lock: 'lock',
  info: 'info', success: 'check-circle', warning: 'alert-triangle', error: 'alert-circle', neutral: 'circle',
  attention: 'zap', trend: 'trending-up', inbox: 'inbox',
  // appearance (Prompt 4)
  appearance: 'droplet', layout: 'layout', expand: 'chevrons-right', collapse: 'chevrons-left', sun: 'sun', moon: 'moon', monitor: 'monitor', density: 'align-justify', sparkle: 'star',
} as const satisfies Record<string, FeatherName>;

export type IconName = keyof typeof ICONS;

type Props = {
  name: IconName;
  /** A size token or a pixel value (default md = 20). */
  size?: keyof typeof iconSize | number;
  color?: string;
  /**
   * Give a label only when the icon carries meaning on its own (an icon-only button labels the button instead).
   * Without a label the icon is decorative and hidden from assistive technology; meaning always comes from text.
   */
  label?: string;
};

export function Icon({ name, size = 'md', color = colors.text, label }: Props) {
  const px = typeof size === 'number' ? size : iconSize[size];
  return label ? (
    <Feather name={ICONS[name]} size={px} color={color} accessible accessibilityRole="image" accessibilityLabel={label} />
  ) : (
    <Feather name={ICONS[name]} size={px} color={color} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden />
  );
}
