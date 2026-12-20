import React, { useMemo, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Plus, X, Loader2, Layers } from 'lucide-react';
import { previewTagQuery, tagQueryHasTags } from '../api/projects';
import type { TagQueryGroup, TagQueryNode } from '../api/projects';
import type { TagWithCount } from '../api/tags';
import { familyStyle } from './tagColors';
import TagPicker from './TagPicker';
import TagPill from './TagPill';
import { Button, IconButton, Segmented } from './ui';

// Nesting levels offered below the root group. The backend accepts a bit more.
const MAX_NESTING = 3;

/**
 * Renders a project's rule text ("(Alpha AND Beta) OR NOT Gamma") with tag names as pills.
 * shortcut: tags are matched by name, so a name containing " AND "/" OR " or shared by two
 * folders shows as plain text / the first match; render from the tag_query tree if that matters.
 */
export function RuleText({ text, allTags, className = '' }: { text: string; allTags: TagWithCount[]; className?: string }): React.ReactElement {
  const byName = useMemo(() => {
    const m = new Map<string, TagWithCount>();
    for (const t of allTags) if (!m.has(t.name)) m.set(t.name, t);
    return m;
  }, [allTags]);
  if (!text) return <span className={`text-muted-foreground ${className}`}>No tags selected</span>;
  const parts = text.split(/(\(|\)|\bAND\b|\bOR\b|\bNOT\b)/).map((p) => p.trim()).filter(Boolean);
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 ${className}`}>
      {parts.map((p, i) => {
        if (p === 'AND' || p === 'OR' || p === 'NOT') {
          return (
            <span key={i} className={`text-xs ${p === 'NOT' ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>
              {p.toLowerCase()}
            </span>
          );
        }
        if (p === '(' || p === ')') return <span key={i} className="text-muted-foreground">{p}</span>;
        const tag = byName.get(p);
        return tag ? <TagPill key={i} tag={tag} /> : <span key={i} className="text-[12.5px] text-foreground">{p}</span>;
      })}
    </span>
  );
}

interface GroupEditorProps {
  group: TagQueryGroup;
  depth: number;
  allTags: TagWithCount[];
  tagsById: Map<number, TagWithCount>;
  onChange: (group: TagQueryGroup) => void;
  onRemove?: () => void;
}

function GroupEditor({ group, depth, allTags, tagsById, onChange, onRemove }: GroupEditorProps): React.ReactElement {
  const [picking, setPicking] = useState(false);
  const isRoot = depth === 0;

  const setChildren = (children: TagQueryNode[]): void => onChange({ ...group, children });
  const updateChild = (index: number, node: TagQueryNode): void =>
    setChildren(group.children.map((c, i) => (i === index ? node : c)));
  const removeChild = (index: number): void => setChildren(group.children.filter((_, i) => i !== index));

  // Alternate AND/OR with depth: a sub-group is almost always the "other" operator.
  const addGroup = (): void =>
    setChildren([
      ...group.children,
      { type: 'group', op: group.op === 'and' ? 'or' : 'and', not: false, children: [] },
    ]);

  const usedTagIds = group.children.flatMap((c) => (c.type === 'tag' ? [c.tag_id] : []));
  const toggleTag = (tag: TagWithCount): void =>
    usedTagIds.includes(tag.id)
      ? setChildren(group.children.filter((c) => !(c.type === 'tag' && c.tag_id === tag.id)))
      : setChildren([...group.children, { type: 'tag', tag_id: tag.id, not: false }]);

  return (
    <div className={isRoot ? 'space-y-3' : 'space-y-3 rounded-lg border border-border bg-muted/50 p-3'}>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {!isRoot && (
          <button
            type="button"
            onClick={() => onChange({ ...group, not: !group.not })}
            aria-pressed={group.not}
            title={group.not ? 'Click to stop negating this group' : 'Click to negate this whole group'}
            className={`px-2 h-6 text-[11px] font-bold tracking-wide rounded-md border transition-colors cursor-pointer ${
              group.not
                ? 'bg-destructive/10 text-destructive border-destructive/40'
                : 'bg-card text-muted-foreground border-input hover:text-foreground'
            }`}
          >
            NOT
          </button>
        )}
        <span className="text-muted-foreground">Recording has</span>
        <Segmented
          label="Match mode"
          value={group.op}
          onChange={(op) => onChange({ ...group, op })}
          options={[
            { value: 'and', label: <span title="All of the items below must match (AND)">ALL</span> },
            { value: 'or', label: <span title="At least one of the items below must match (OR)">ANY</span> },
          ]}
        />
        <span className="text-muted-foreground">of:</span>
        {onRemove && <IconButton label="Remove group" icon={X} tone="danger" onClick={onRemove} className="ml-auto !w-7 !h-7" />}
      </div>

      {group.children.some((c) => c.type === 'tag') && (
        <div className="flex flex-wrap gap-1.5">
          {group.children.map((child, index) => {
            if (child.type !== 'tag') return null;
            const tag = tagsById.get(child.tag_id);
            const full = tag?.parent_name ? `${tag.parent_name} › ${tag.name}` : tag?.name ?? `#${child.tag_id}`;
            return (
              <span
                key={`tag-${child.tag_id}`}
                style={child.not ? ({ '--c': '#b91c1c' } as React.CSSProperties) : tag ? familyStyle(tag) : undefined}
                className="tag-token !pl-1"
                title={full}
              >
                <button
                  type="button"
                  onClick={() => updateChild(index, { ...child, not: !child.not })}
                  aria-pressed={child.not}
                  title={child.not ? 'Excluded — click to include instead' : 'Click to exclude recordings with this tag (NOT)'}
                  className={`px-1.5 rounded text-[10px] font-bold uppercase tracking-wide cursor-pointer transition-opacity ${
                    child.not ? 'bg-destructive text-destructive-foreground' : 'opacity-50 hover:opacity-100'
                  }`}
                >
                  not
                </button>
                {tag?.parent_name && <span className="opacity-60">{tag.parent_name} ›</span>}
                <span>{tag?.name ?? `#${child.tag_id}`}</span>
                <button
                  type="button"
                  onClick={() => removeChild(index)}
                  className="grid place-items-center w-[18px] h-[18px] rounded opacity-60 hover:opacity-100 hover:bg-black/5 cursor-pointer"
                  aria-label={`Remove tag ${full}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}

      {group.children.map((child, index) =>
        child.type === 'group' ? (
          <GroupEditor
            key={`group-${index}`}
            group={child}
            depth={depth + 1}
            allTags={allTags}
            tagsById={tagsById}
            onChange={(g) => updateChild(index, g)}
            onRemove={() => removeChild(index)}
          />
        ) : null,
      )}

      {isRoot && group.children.length === 0 && (
        <p className="text-xs text-muted-foreground">Nothing selected yet — add a tag to start.</p>
      )}

      <div className="flex items-center gap-2">
        <div className="relative">
          <Button
            size="sm"
            icon={Plus}
            // Keep TagPicker's outside-click handler from closing it just before this click toggles it.
            onMouseDown={(e) => { if (picking) e.stopPropagation(); }}
            onClick={() => setPicking((v) => !v)}
            aria-expanded={picking}
          >
            Tag
          </Button>
          {picking && (
            <TagPicker allTags={allTags} selectedIds={usedTagIds} onToggle={toggleTag} onClose={() => setPicking(false)} />
          )}
        </div>
        {depth < MAX_NESTING && (
          <Button
            size="sm"
            icon={Layers}
            onClick={addGroup}
            title="Add a sub-group to combine tags differently, e.g. (A AND B) OR C"
          >
            Group
          </Button>
        )}
        {isRoot && allTags.length === 0 && (
          <span className="text-xs text-muted-foreground">No tags yet — create some in the Tags page first.</span>
        )}
      </div>
    </div>
  );
}

interface TagQueryBuilderProps {
  value: TagQueryGroup;
  onChange: (value: TagQueryGroup) => void;
  allTags: TagWithCount[];
}

export default function TagQueryBuilder({ value, onChange, allTags }: TagQueryBuilderProps): React.ReactElement {
  const tagsById = useMemo(() => new Map(allTags.map((t) => [t.id, t])), [allTags]);
  const hasTags = tagQueryHasTags(value);

  const { data: preview, error, isFetching } = useQuery({
    queryKey: ['tag-query-preview', value],
    queryFn: () => previewTagQuery(value),
    enabled: hasTags,
    placeholderData: keepPreviousData,
    retry: false,
  });

  return (
    <div className="space-y-3">
      <GroupEditor group={value} depth={0} allTags={allTags} tagsById={tagsById} onChange={onChange} />

      {hasTags && (
        <div className="rounded-lg bg-muted px-3 py-2.5 space-y-1">
          {error ? (
            <div className="text-xs text-destructive">{error.message}</div>
          ) : preview ? (
            <>
              <div className="font-mono text-xs text-foreground break-words">{preview.text}</div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {isFetching && <Loader2 className="w-3 h-3 animate-spin" aria-hidden />}
                <span>
                  <b className="font-semibold text-foreground">
                    {preview.total} recording{preview.total === 1 ? '' : 's'}
                  </b>{' '}
                  match · {preview.summarized} with a summary (only those are used for the report)
                </span>
              </div>
            </>
          ) : (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" aria-label="Loading preview" />
          )}
        </div>
      )}
    </div>
  );
}
