import React, { useRef, useState } from 'react';
import { FolderInput, GripVertical, Pencil, Trash2 } from 'lucide-react';
import type { TagWithCount } from '../../api/tags';
import { familyStyle } from '../tagColors';
import { IconButton, MenuItem, popoverClass, useDismiss } from '../ui';
import NameInput from './NameInput';

export interface MoveTarget {
  /** null = Unfiled (no parent). */
  id: number | null;
  name: string;
  dotStyle: React.CSSProperties;
}

/** One tag inside a folder (or Unfiled): drag handle, name, count, rename / move / delete. */
export default function TagRow({
  tag,
  targets,
  onRename,
  onMove,
  onDelete,
  onDragStart,
  onDragEnd,
  extra,
}: {
  tag: TagWithCount;
  targets: MoveTarget[];
  onRename: (name: string) => Promise<unknown>;
  onMove: (parentId: number | null) => Promise<unknown>;
  onDelete: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  /** Extra action button(s), shown before "Move to…". */
  extra?: React.ReactNode;
}): React.ReactElement {
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);

  const move = (parentId: number | null): void => {
    setMenuOpen(false);
    setError(null);
    onMove(parentId).catch((e: Error) => setError(e.message));
  };

  return (
    <li
      draggable={!renaming}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="group grid grid-cols-[18px_minmax(0,1fr)_auto_auto] items-center gap-x-3 px-3.5 py-2 min-h-[46px] border-b border-border last:border-b-0 hover:bg-background transition-colors"
    >
      <GripVertical className="w-4 h-4 text-faint cursor-grab active:cursor-grabbing" aria-hidden />
      {renaming ? (
        <NameInput
          className="col-span-3"
          initial={tag.name}
          label={`New name for ${tag.name}`}
          autoFocus
          onSubmit={async (name) => {
            await onRename(name);
            setRenaming(false);
          }}
          onCancel={() => setRenaming(false)}
        />
      ) : (
        <>
          <span className="flex items-center gap-2 min-w-0" style={familyStyle(tag)}>
            <span className="tag-dot" aria-hidden />
            <span className="truncate text-[13.5px] text-foreground">{tag.name}</span>
          </span>
          <span className="text-[12.5px] text-muted-foreground whitespace-nowrap">
            {tag.record_count} {tag.record_count === 1 ? 'recording' : 'recordings'}
          </span>
          <span
            className={`flex items-center gap-0.5 justify-end transition-opacity ${
              menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100'
            }`}
          >
            <IconButton label={`Rename ${tag.name}`} icon={Pencil} onClick={() => setRenaming(true)} />
            {extra}
            <div className="relative" ref={menuRef}>
              <IconButton
                label={`Move ${tag.name} to…`}
                icon={FolderInput}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                active={menuOpen}
                onClick={() => setMenuOpen((o) => !o)}
              />
              {menuOpen && (
                <div role="menu" aria-label={`Move ${tag.name} to`} className={`${popoverClass} right-0 top-9 w-60 py-1 max-h-72 overflow-auto`}>
                  <p className="px-3 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">Move to</p>
                  {targets.length === 0 ? (
                    <p className="px-3 py-2 text-sm text-muted-foreground">No other folder yet.</p>
                  ) : (
                    targets.map((t) => (
                      <MenuItem key={t.id ?? 'unfiled'} onClick={() => move(t.id)}>
                        <span className="flex items-center gap-2" style={t.dotStyle}>
                          <span className="folder-dot" aria-hidden />
                          {t.name}
                        </span>
                      </MenuItem>
                    ))
                  )}
                </div>
              )}
            </div>
            <IconButton label={`Delete ${tag.name}`} icon={Trash2} tone="danger" onClick={onDelete} />
          </span>
        </>
      )}
      {error && (
        <p role="alert" className="col-start-2 col-span-3 text-xs text-destructive pb-1">
          {error}
        </p>
      )}
    </li>
  );
}
