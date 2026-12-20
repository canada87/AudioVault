import React, { useMemo, useRef, useState } from 'react';
import { Check, Plus, Search } from 'lucide-react';
import type { TagWithCount } from '../api/tags';
import { buildTagTree } from '../lib/tags';
import { familyStyle } from './tagColors';
import { popoverClass, useDismiss } from './ui';

interface TagPickerProps {
  allTags: TagWithCount[];
  selectedIds: number[];
  onToggle: (tag: TagWithCount) => void;
  /** Omit to hide the "create" row. */
  onCreate?: (name: string, parentId: number | null) => void | Promise<void>;
  onClose: () => void;
  className?: string;
}

type Option =
  | { kind: 'tag'; tag: TagWithCount; depth: 0 | 1 }
  | { kind: 'label'; text: string; color?: React.CSSProperties }
  | { kind: 'create' };

// Searchable checklist of tags grouped by folder. Stays open while toggling several tags.
export default function TagPicker({
  allTags,
  selectedIds,
  onToggle,
  onCreate,
  onClose,
  className = 'top-full left-0 mt-1.5',
}: TagPickerProps): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [hl, setHl] = useState(0);
  const tree = useMemo(() => buildTagTree(allTags), [allTags]);
  const q = query.trim().toLowerCase();
  const match = (t: TagWithCount): boolean => !q || t.name.toLowerCase().includes(q);

  useDismiss(true, onClose, ref);

  const options: Option[] = [];
  let firstMatchFolder: number | null = null;
  for (const f of tree.folders) {
    const folderHit = match(f.tag);
    const kids = folderHit ? f.children : f.children.filter(match);
    if (!folderHit && kids.length === 0) continue;
    if (firstMatchFolder === null && kids.length > 0) firstMatchFolder = f.tag.id;
    options.push({ kind: 'tag', tag: f.tag, depth: 0 });
    kids.forEach((k) => options.push({ kind: 'tag', tag: k, depth: 1 }));
  }
  const loose = tree.loose.filter(match);
  if (loose.length > 0) {
    options.push({ kind: 'label', text: 'Other tags' });
    loose.forEach((t) => options.push({ kind: 'tag', tag: t, depth: 0 }));
  }
  const exact = allTags.some((t) => t.name.toLowerCase() === q);
  if (onCreate && q && !exact) options.push({ kind: 'create' });

  const [createIn, setCreateIn] = useState<number | null | undefined>(undefined);
  const createFolder = createIn === undefined ? firstMatchFolder : createIn;

  const selectable = options.map((o, i) => (o.kind === 'label' ? -1 : i)).filter((i) => i >= 0);
  const hlIndex = selectable[Math.min(hl, selectable.length - 1)] ?? -1;

  const activate = (o: Option): void => {
    if (o.kind === 'tag') onToggle(o.tag);
    if (o.kind === 'create' && onCreate) {
      void onCreate(query.trim(), createFolder ?? null);
      setQuery('');
      setHl(0);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHl((h) => Math.min(h + 1, selectable.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHl((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' && hlIndex >= 0) {
      e.preventDefault();
      activate(options[hlIndex]);
    }
  };

  return (
    <div ref={ref} className={`${popoverClass} w-[330px] ${className}`} role="dialog" aria-label="Choose tags">
      <div className="p-2.5 border-b border-border">
        <label className="flex items-center gap-2 rounded-lg border border-primary ring-[3px] ring-primary/15 px-2.5 py-1.5">
          <Search className="w-4 h-4 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHl(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Find or create a tag"
            aria-label="Find or create a tag"
            className="flex-1 bg-transparent outline-none text-[13.5px]"
          />
        </label>
      </div>
      <div className="max-h-[300px] overflow-auto py-1" role="listbox" aria-multiselectable>
        {options.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">No tags yet.</p>}
        {options.map((o, i) => {
          if (o.kind === 'label') {
            return (
              <div key={`l-${o.text}`} className="section-label px-3 pt-2.5 pb-1">
                {o.text}
              </div>
            );
          }
          if (o.kind === 'create') {
            return (
              <div
                key="create"
                className={`flex items-center gap-2 px-3 py-2 mt-1 border-t border-border text-[13.5px] ${i === hlIndex ? 'bg-muted' : ''}`}
                onMouseEnter={() => setHl(selectable.indexOf(i))}
              >
                <button type="button" onClick={() => activate(o)} className="flex items-center gap-1.5 text-primary font-medium cursor-pointer">
                  <Plus className="w-4 h-4" aria-hidden />
                  Create “{query.trim()}”
                </button>
                <span className="text-muted-foreground">in</span>
                <select
                  value={createFolder ?? ''}
                  onChange={(e) => setCreateIn(e.target.value === '' ? null : Number(e.target.value))}
                  aria-label="Folder for the new tag"
                  className="min-w-0 flex-1 rounded-md border border-input bg-card px-1.5 py-1 text-[12.5px]"
                >
                  <option value="">No folder</option>
                  {tree.folders.map((f) => (
                    <option key={f.tag.id} value={f.tag.id}>
                      {f.tag.name}
                    </option>
                  ))}
                  {/* A loose tag can become a folder too */}
                  {tree.loose.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            );
          }
          const on = selectedIds.includes(o.tag.id);
          const isFolder = o.depth === 0 && tree.folders.some((f) => f.tag.id === o.tag.id);
          return (
            <button
              key={o.tag.id}
              type="button"
              role="option"
              aria-selected={on}
              onClick={() => activate(o)}
              onMouseEnter={() => setHl(selectable.indexOf(i))}
              style={familyStyle(o.tag)}
              className={`w-full flex items-center gap-2.5 py-1.5 pr-3 text-[13.5px] text-left cursor-pointer ${
                o.depth ? 'pl-8' : 'pl-3'
              } ${i === hlIndex ? 'bg-muted' : ''} ${isFolder ? 'font-semibold mt-1' : ''}`}
            >
              <span
                aria-hidden
                className={`grid place-items-center w-4 h-4 rounded border-[1.5px] ${on ? 'text-white' : 'border-input'}`}
                style={on ? { background: 'var(--c)', borderColor: 'var(--c)' } : undefined}
              >
                {on && <Check className="w-3 h-3" strokeWidth={3} />}
              </span>
              {isFolder && <span className="folder-dot" aria-hidden />}
              <span className="flex-1 truncate">{o.tag.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums font-normal">{o.tag.record_count}</span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-3 px-3 py-2 border-t border-border text-[11.5px] text-muted-foreground">
        <span>↑↓ move</span>
        <span>Enter toggle</span>
        <span>Esc close</span>
      </div>
    </div>
  );
}
