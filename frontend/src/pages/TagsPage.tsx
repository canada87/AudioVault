import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderPlus, Loader2, Pencil, Plus, Search, Tags, Trash2 } from 'lucide-react';
import { fetchTags, createTag, patchTag, deleteTag } from '../api/tags';
import type { TagWithCount } from '../api/tags';
import ConfirmDialog from '../components/ConfirmDialog';
import { Button, Card, EmptyState, IconButton } from '../components/ui';
import { familyStyle } from '../components/tagColors';
import { buildTagTree } from '../lib/tags';
import type { TagFolder } from '../lib/tags';
import NameInput from '../components/tags/NameInput';
import TagRow from '../components/tags/TagRow';
import type { MoveTarget } from '../components/tags/TagRow';

const UNFILED_STYLE = { '--c': '#a8a29e' } as React.CSSProperties;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

type DropState = { target: number | null; problem: string | null };

export default function TagsPage(): React.ReactElement {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  // A folder id, 'unfiled', or null (= first folder).
  const [selected, setSelected] = useState<number | 'unfiled' | null>(null);
  // Root tags shown as folders even with no children: new folders, and folders the user just emptied.
  const [kept, setKept] = useState<Set<number>>(new Set());
  const [renamingFolder, setRenamingFolder] = useState<number | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<TagWithCount | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [drop, setDrop] = useState<DropState | null>(null);

  const { data: allTags = [], isLoading } = useQuery({ queryKey: ['tags'], queryFn: fetchTags });

  const invalidate = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['tags'] });
    void queryClient.invalidateQueries({ queryKey: ['records'] });
  };
  const keep = (id: number): void => setKept((prev) => new Set(prev).add(id));

  const tree = useMemo(() => buildTagTree(allTags), [allTags]);
  const folders = useMemo<TagFolder[]>(() => {
    const extra = tree.loose.filter((t) => kept.has(t.id)).map((tag) => ({ tag, children: [] }));
    return [...tree.folders, ...extra].sort((a, b) => a.tag.name.localeCompare(b.tag.name));
  }, [tree, kept]);
  const loose = useMemo(() => tree.loose.filter((t) => !kept.has(t.id)), [tree, kept]);

  // Search: a folder stays if its name or one of its tags matches (all its tags when the folder matches).
  const q = search.trim().toLowerCase();
  const matches = (t: TagWithCount): boolean => t.name.toLowerCase().includes(q);
  const shownFolders = q
    ? folders.flatMap((f) => {
        if (matches(f.tag)) return [f];
        const children = f.children.filter(matches);
        return children.length ? [{ ...f, children }] : [];
      })
    : folders;
  const shownLoose = q ? loose.filter(matches) : loose;

  const folder = selected === 'unfiled' ? undefined : shownFolders.find((f) => f.tag.id === selected) ?? shownFolders[0];

  const hasChildren = (id: number): boolean => allTags.some((t) => t.parent_id === id);

  /** Why a tag can't go under targetId (null = Unfiled), or null if it can. Same rule as the backend. */
  const moveProblem = (tagId: number, targetId: number | null): string | null => {
    const tag = tree.byId.get(tagId);
    if (!tag) return 'This tag no longer exists';
    if (targetId === tagId) return "A tag can't go inside itself";
    if ((tag.parent_id ?? null) === targetId) return 'Already here';
    if (targetId !== null && hasChildren(tagId)) return "It has tags inside: a folder can't go in another folder";
    return null;
  };

  const moveTag = async (id: number, parentId: number | null): Promise<void> => {
    const from = tree.byId.get(id)?.parent_id;
    if (from != null) keep(from); // don't let the source folder vanish when its last tag leaves
    await patchTag(id, { parent_id: parentId });
    invalidate();
  };
  const renameTag = async (id: number, name: string): Promise<void> => {
    await patchTag(id, { name });
    invalidate();
  };
  const addTag = async (name: string, parentId: number | null): Promise<void> => {
    await createTag(name, parentId);
    invalidate();
  };

  const moveTargets = (tag: TagWithCount): MoveTarget[] => [
    ...folders
      .filter((f) => f.tag.id !== tag.id && f.tag.id !== tag.parent_id)
      .map((f) => ({ id: f.tag.id, name: f.tag.name, dotStyle: familyStyle(f.tag) })),
    ...(tag.parent_id != null ? [{ id: null, name: 'Unfiled', dotStyle: UNFILED_STYLE }] : []),
  ];

  // --- drag and drop (HTML5); "Move to…" is the keyboard alternative ---
  const startDrag = (id: number) => (e: React.DragEvent): void => {
    e.dataTransfer.setData('text/plain', String(id));
    e.dataTransfer.effectAllowed = 'move';
    setDragId(id);
    setPageError(null);
  };
  const endDrag = (): void => {
    setDragId(null);
    setDrop(null);
  };
  const dropHandlers = (targetId: number | null): React.HTMLAttributes<HTMLElement> => ({
    onDragOver: (e) => {
      if (dragId === null) return;
      const problem = moveProblem(dragId, targetId);
      if (!problem) e.preventDefault();
      if (drop?.target !== targetId || drop.problem !== problem) setDrop({ target: targetId, problem });
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
    },
    onDrop: (e) => {
      e.preventDefault();
      const id = dragId;
      endDrag();
      if (id === null || moveProblem(id, targetId)) return;
      moveTag(id, targetId).catch((err: Error) => setPageError(err.message));
    },
  });

  const rowProps = (tag: TagWithCount) => ({
    tag,
    targets: moveTargets(tag),
    onRename: (name: string) => renameTag(tag.id, name),
    onMove: (parentId: number | null) => moveTag(tag.id, parentId),
    onDelete: () => setConfirmDelete(tag),
    onDragStart: startDrag(tag.id),
    onDragEnd: endDrag,
  });

  const runDelete = (tag: TagWithCount): void => {
    setConfirmDelete(null);
    setPageError(null);
    if (tag.parent_id != null) keep(tag.parent_id);
    deleteTag(tag.id)
      .then(invalidate)
      .catch((e: Error) => setPageError(e.message));
  };

  const deleteText = (tag: TagWithCount): string => {
    const kids = allTags.filter((t) => t.parent_id === tag.id).length;
    const parts: string[] = [];
    if (tag.record_count > 0) parts.push(`"${tag.name}" will be removed from the ${plural(tag.record_count, 'recording')} that have it.`);
    if (kids > 0) parts.push(`Its ${plural(kids, 'tag')} are not deleted: they move to Unfiled and keep their recordings.`);
    parts.push('This cannot be undone.');
    return parts.join(' ');
  };

  // --- left pane item (a folder or Unfiled), also a drop target ---
  const folderItem = (opts: {
    key: string;
    targetId: number | null;
    name: string;
    sub: string;
    count: number;
    countTitle: string;
    dotStyle: React.CSSProperties;
    active: boolean;
    onSelect: () => void;
    dragTagId?: number;
  }): React.ReactElement => {
    const d = drop && drop.target === opts.targetId ? drop : null;
    return (
      <li key={opts.key} {...dropHandlers(opts.targetId)}>
        <div
          role="button"
          tabIndex={0}
          aria-current={opts.active ? 'true' : undefined}
          draggable={opts.dragTagId !== undefined}
          onDragStart={opts.dragTagId !== undefined ? startDrag(opts.dragTagId) : undefined}
          onDragEnd={endDrag}
          onClick={opts.onSelect}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              opts.onSelect();
            }
          }}
          className={`flex items-center gap-2.5 px-3.5 py-2 mx-2 rounded-[9px] cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            d && !d.problem
              ? 'ring-2 ring-primary bg-primary-soft'
              : d
                ? 'ring-2 ring-destructive/50'
                : opts.active
                  ? 'bg-card shadow-[0_0_0_1px_hsl(var(--border))]'
                  : 'hover:bg-muted'
          }`}
        >
          <span className="folder-dot !w-3 !h-3" style={opts.dotStyle} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">{opts.name}</span>
            <span className={`block text-xs ${d ? (d.problem ? 'text-destructive' : 'text-primary') : 'text-muted-foreground'}`}>
              {d ? d.problem ?? 'Drop to move here' : opts.sub}
            </span>
          </span>
          <span className="text-xs text-muted-foreground" title={opts.countTitle}>
            {opts.count}
          </span>
        </div>
      </li>
    );
  };

  const total = (f: TagFolder): number => f.tag.record_count + f.children.reduce((n, c) => n + c.record_count, 0);
  const unfiledActive = !folder;
  const errorBanner = pageError && (
    <p role="alert" className="mx-8 mb-3 px-3 py-2 rounded-lg bg-destructive/10 text-sm text-destructive">
      {pageError}
    </p>
  );

  return (
    <div className="h-full flex min-h-0">
      {/* Left: folders */}
      <aside className="w-[300px] shrink-0 border-r border-border bg-background flex flex-col min-h-0">
        <div className="px-5 pt-6 pb-3">
          <h1 className="font-serif text-[26px] font-medium leading-tight text-foreground">Tags</h1>
          <p className="text-[13px] text-muted-foreground">
            {plural(folders.length, 'folder')} · {plural(allTags.length, 'tag')}
          </p>
        </div>
        <div className="px-3.5 pb-2.5">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a tag"
              aria-label="Find a tag"
              className="w-full h-9 pl-9 pr-3 text-[13.5px] rounded-lg border border-input bg-card placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-auto pb-3">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-label="Loading tags" />
            </div>
          ) : (
            <ul className="space-y-0.5">
              {shownFolders.map((f) =>
                folderItem({
                  key: String(f.tag.id),
                  targetId: f.tag.id,
                  name: f.tag.name,
                  sub: plural(f.children.length, 'tag'),
                  count: total(f),
                  countTitle: 'Uses of this folder and its tags',
                  dotStyle: familyStyle(f.tag),
                  active: folder?.tag.id === f.tag.id,
                  onSelect: () => {
                    setSelected(f.tag.id);
                    keep(f.tag.id);
                  },
                  dragTagId: f.tag.id,
                }),
              )}
              {folderItem({
                key: 'unfiled',
                targetId: null,
                name: 'Unfiled',
                sub: 'Tags with no folder',
                count: shownLoose.length,
                countTitle: 'Tags with no folder',
                dotStyle: UNFILED_STYLE,
                active: unfiledActive,
                onSelect: () => setSelected('unfiled'),
              })}
            </ul>
          )}
          <div className="px-3.5 pt-3">
            {creatingFolder ? (
              <NameInput
                label="New folder name"
                placeholder="Folder name"
                autoFocus
                onSubmit={async (name) => {
                  const tag = await createTag(name, null);
                  keep(tag.id);
                  setSelected(tag.id);
                  setCreatingFolder(false);
                  setSearch('');
                  invalidate();
                }}
                onCancel={() => setCreatingFolder(false)}
              />
            ) : (
              <Button icon={FolderPlus} className="w-full" onClick={() => setCreatingFolder(true)}>
                New folder
              </Button>
            )}
          </div>
          <p className="px-5 pt-3 text-xs text-muted-foreground">
            A folder can't go inside another folder: AudioVault keeps tags to two levels.
          </p>
        </div>
      </aside>

      {/* Right: tags of the selected folder, or the loose ones */}
      <section className="flex-1 min-w-0 overflow-auto pb-10">
        {isLoading ? null : folder ? (
          <>
            <div className="flex flex-wrap items-end gap-4 px-8 pt-7 pb-5">
              <div className="min-w-0 flex-1">
                {renamingFolder === folder.tag.id ? (
                  <NameInput
                    className="max-w-sm"
                    initial={folder.tag.name}
                    label={`New name for folder ${folder.tag.name}`}
                    autoFocus
                    onSubmit={async (name) => {
                      await renameTag(folder.tag.id, name);
                      setRenamingFolder(null);
                    }}
                    onCancel={() => setRenamingFolder(null)}
                  />
                ) : (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="folder-dot !w-3.5 !h-3.5" style={familyStyle(folder.tag)} aria-hidden />
                    <h2 className="font-serif text-[32px] font-medium leading-tight tracking-[-0.01em] text-foreground truncate">
                      {folder.tag.name}
                    </h2>
                    <IconButton label={`Rename folder ${folder.tag.name}`} icon={Pencil} onClick={() => setRenamingFolder(folder.tag.id)} />
                  </div>
                )}
                <p className="text-[13.5px] text-muted-foreground mt-0.5">
                  Folder with {plural(folder.children.length, 'tag')} · the folder tag itself is on{' '}
                  {plural(folder.tag.record_count, 'recording')}
                </p>
              </div>
              <Button variant="danger-ghost" icon={Trash2} onClick={() => setConfirmDelete(folder.tag)}>
                Delete folder
              </Button>
            </div>
            {errorBanner}
            <div className="px-8">
              <Card className="overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-border bg-background">
                  <NameInput
                    key={folder.tag.id}
                    icon={Plus}
                    label={`New tag in ${folder.tag.name}`}
                    placeholder={`New tag in ${folder.tag.name}…`}
                    submitLabel="Add"
                    onSubmit={(name) => addTag(name, folder.tag.id)}
                  />
                </div>
                {folder.children.length === 0 ? (
                  <EmptyState icon={Tags} title="No tags in this folder yet">
                    Add one above, or drag a tag onto this folder on the left.
                  </EmptyState>
                ) : (
                  <ul>
                    {folder.children.map((t) => (
                      <TagRow key={t.id} {...rowProps(t)} />
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        ) : (
          <>
            <div className="px-8 pt-7 pb-5">
              <div className="flex items-center gap-2.5">
                <span className="folder-dot !w-3.5 !h-3.5" style={UNFILED_STYLE} aria-hidden />
                <h2 className="font-serif text-[32px] font-medium leading-tight tracking-[-0.01em] text-foreground">Unfiled</h2>
              </div>
              <p className="text-[13.5px] text-muted-foreground mt-0.5">
                {plural(shownLoose.length, 'tag')} with no folder · drag one onto a folder, or use “Move to…”
              </p>
            </div>
            {errorBanner}
            <div className="px-8">
              <Card className="overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-border bg-background">
                  <NameInput
                    icon={Plus}
                    label="New tag with no folder"
                    placeholder="New tag…"
                    submitLabel="Add"
                    onSubmit={(name) => addTag(name, null)}
                  />
                </div>
                {shownLoose.length === 0 ? (
                  <EmptyState icon={Tags} title={q ? 'No tags match your search' : 'Every tag is in a folder'} />
                ) : (
                  <ul>
                    {shownLoose.map((t) => (
                      <TagRow
                        key={t.id}
                        {...rowProps(t)}
                        extra={
                          <IconButton
                            label={`Make ${t.name} a folder`}
                            icon={FolderPlus}
                            onClick={() => {
                              keep(t.id);
                              setSelected(t.id);
                              setSearch('');
                            }}
                          />
                        }
                      />
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        )}
      </section>

      <ConfirmDialog
        open={confirmDelete !== null}
        title={
          confirmDelete
            ? hasChildren(confirmDelete.id) || kept.has(confirmDelete.id)
              ? `Delete folder "${confirmDelete.name}"?`
              : `Delete tag "${confirmDelete.name}"?`
            : ''
        }
        description={confirmDelete ? deleteText(confirmDelete) : ''}
        confirmLabel="Delete"
        destructive
        onConfirm={() => confirmDelete && runDelete(confirmDelete)}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
