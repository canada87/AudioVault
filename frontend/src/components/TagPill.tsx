import React from 'react';
import { X } from 'lucide-react';
import type { Tag } from '../api/records';
import { familyStyle } from './tagColors';

interface TagPillProps {
  tag: Tag;
  onRemove?: (id: number) => void;
  onClick?: (tag: Tag) => void;
  /** Compact dot + name, for dense lists. */
  mini?: boolean;
  className?: string;
}

export default function TagPill({ tag, onRemove, onClick, mini = false, className = '' }: TagPillProps): React.ReactElement {
  const hasParent = tag.parent_id != null && tag.parent_name;
  const full = hasParent ? `${tag.parent_name} › ${tag.name}` : tag.name;

  if (mini) {
    return (
      <span className={`tag-mini ${className}`} style={familyStyle(tag)} title={full}>
        <span className="tag-dot" aria-hidden />
        {tag.name}
      </span>
    );
  }

  const label = (
    <>
      {hasParent && <span className="opacity-60">{tag.parent_name} ›</span>}
      <span className={hasParent ? '' : 'font-semibold'}>{tag.name}</span>
    </>
  );

  return (
    <span className={`tag-pill ${onRemove ? 'pr-0.5' : ''} ${className}`} style={familyStyle(tag)}>
      {onClick ? (
        <button
          type="button"
          onClick={() => onClick(tag)}
          title={`Show recordings tagged ${full}`}
          className="inline-flex items-center gap-1 hover:underline cursor-pointer"
        >
          {label}
        </button>
      ) : (
        label
      )}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(tag.id);
          }}
          className="grid place-items-center w-[18px] h-[18px] rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 cursor-pointer"
          aria-label={`Remove tag ${full}`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </span>
  );
}
