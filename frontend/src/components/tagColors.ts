import type React from 'react';
import type { Tag } from '../api/records';

// One colour per tag family: a parent tag (folder) and its children share it.
// Used through the CSS variable --c by .tag-pill, .tag-token, .tag-dot… in index.css.
const PALETTE = ['#c2410c', '#1d4ed8', '#15803d', '#7c3aed', '#be123c', '#0e7490', '#a16207', '#4338ca'] as const;

export function familyColor(tag: Pick<Tag, 'id' | 'parent_id'>): string {
  const familyId = tag.parent_id ?? tag.id;
  return PALETTE[familyId % PALETTE.length];
}

export function familyStyle(tag: Pick<Tag, 'id' | 'parent_id'>): React.CSSProperties {
  return { '--c': familyColor(tag) } as React.CSSProperties;
}
