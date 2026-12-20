import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, Hourglass, Inbox, Settings2, Sparkles } from 'lucide-react';
import type { Stats } from '../../api/stats';
import type { TagWithCount } from '../../api/tags';
import type { TagTree } from '../../lib/tags';
import { folderToken } from '../../lib/tags';
import { familyStyle } from '../tagColors';

export const VIEWS = [
  { status: '', label: 'All recordings', icon: Inbox },
  { status: 'pending', label: 'Waiting', icon: Hourglass },
  { status: 'transcribing,processing', label: 'In progress', icon: Clock },
  { status: 'transcribed', label: 'To summarize', icon: Sparkles },
  { status: 'done', label: 'Done', icon: CheckCircle2 },
  { status: 'error', label: 'Errors', icon: AlertTriangle },
] as const;

function viewCount(status: string, stats: Stats | undefined): number | undefined {
  if (!stats) return undefined;
  const r = stats.records;
  switch (status) {
    case '':
      return r.total;
    case 'pending':
      return r.pending;
    case 'transcribed':
      return r.transcribed;
    case 'done':
      return r.done;
    case 'error':
      return r.error;
    default:
      // stats has no transcribing/processing counts: they are whatever is left
      return Math.max(0, r.total - r.pending - r.transcribed - r.done - r.error);
  }
}

interface SourcesPaneProps {
  tree: TagTree;
  stats: Stats | undefined;
  statusFilter: string;
  onStatus: (status: string) => void;
  tagFilter: string[];
  /** additive = Ctrl/⌘-click: add or remove the token instead of replacing the filter. */
  onTagToken: (token: string, additive: boolean) => void;
}

const rowBase =
  'w-full flex items-center gap-2 pl-3.5 pr-2.5 py-[5px] rounded-lg text-[13.5px] text-left transition-colors cursor-pointer';
const rowState = (on: boolean): string =>
  on ? 'bg-card text-foreground font-semibold shadow-[0_0_0_1px_hsl(var(--input))]' : 'text-foreground/80 hover:bg-muted';

export default function SourcesPane({ tree, stats, statusFilter, onStatus, tagFilter, onTagToken }: SourcesPaneProps): React.ReactElement {
  // Folders containing an active filter start open.
  const [open, setOpen] = useState<Set<number>>(
    () =>
      new Set(
        tree.folders.filter((f) => f.children.some((c) => tagFilter.includes(String(c.id)))).map((f) => f.tag.id),
      ),
  );
  const [looseOpen, setLooseOpen] = useState(false);

  const toggle = (id: number): void =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const tagRow = (tag: TagWithCount, depth: 0 | 1): React.ReactElement => {
    const token = String(tag.id);
    const on = tagFilter.includes(token);
    return (
      <li key={tag.id}>
        <button
          type="button"
          style={familyStyle(tag)}
          aria-pressed={on}
          onClick={(e) => onTagToken(token, e.ctrlKey || e.metaKey)}
          className={`${rowBase} ${depth ? 'pl-[38px]' : ''} ${rowState(on)}`}
        >
          <span className="tag-dot" aria-hidden />
          <span className="flex-1 truncate">{tag.name}</span>
          <span className="text-xs text-muted-foreground tabular-nums font-normal">{tag.record_count}</span>
        </button>
      </li>
    );
  };

  return (
    <aside className="w-[232px] shrink-0 flex flex-col min-h-0 border-r border-border bg-background" aria-label="Views and tags">
      <div className="flex-1 overflow-auto pb-4">
        <div className="section-label px-4 pt-4 pb-1.5">Views</div>
        <ul className="px-1.5 space-y-px">
          {VIEWS.map(({ status, label, icon: Icon }) => {
            const on = statusFilter === status;
            const count = viewCount(status, stats);
            return (
              <li key={label}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onStatus(status)}
                  className={`${rowBase} ${rowState(on)} ${status === 'error' && !on ? 'text-destructive' : ''}`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden />
                  <span className="flex-1">{label}</span>
                  {count !== undefined && <span className="text-xs text-muted-foreground tabular-nums font-normal">{count}</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center justify-between px-4 pt-5 pb-1.5">
          <span className="section-label">Tags</span>
          <Link to="/tags" className="text-faint hover:text-foreground" aria-label="Manage tags" title="Manage tags">
            <Settings2 className="w-3.5 h-3.5" />
          </Link>
        </div>
        {tree.folders.length === 0 && tree.loose.length === 0 && (
          <p className="px-4 text-xs text-muted-foreground">No tags yet. Add them from a recording.</p>
        )}
        <ul className="px-1.5 space-y-px">
          {tree.folders.map(({ tag, children }) => {
            const token = folderToken(tag.id);
            const on = tagFilter.includes(token);
            const isOpen = open.has(tag.id);
            return (
              <li key={tag.id}>
                <div className="flex items-center" style={familyStyle(tag)}>
                  <button
                    type="button"
                    onClick={() => toggle(tag.id)}
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${tag.name}`}
                    className="grid place-items-center w-6 h-7 -mr-6 z-10 text-faint hover:text-foreground cursor-pointer"
                  >
                    {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={(e) => onTagToken(token, e.ctrlKey || e.metaKey)}
                    title={`Everything in ${tag.name}`}
                    className={`${rowBase} pl-7 ${rowState(on)}`}
                  >
                    <span className="folder-dot" aria-hidden />
                    <span className="flex-1 truncate">{tag.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums font-normal">{children.length} tags</span>
                  </button>
                </div>
                {isOpen && (
                  <ul className="space-y-px">
                    {/* the folder is a tag too: offer it alone when it is used directly */}
                    {tag.record_count > 0 && (
                      <li>
                        <button
                          type="button"
                          style={familyStyle(tag)}
                          aria-pressed={tagFilter.includes(String(tag.id))}
                          onClick={(e) => onTagToken(String(tag.id), e.ctrlKey || e.metaKey)}
                          className={`${rowBase} pl-[38px] italic ${rowState(tagFilter.includes(String(tag.id)))}`}
                        >
                          <span className="tag-dot" aria-hidden />
                          <span className="flex-1 truncate">only “{tag.name}”</span>
                          <span className="text-xs text-muted-foreground tabular-nums not-italic font-normal">{tag.record_count}</span>
                        </button>
                      </li>
                    )}
                    {children.map((c) => tagRow(c, 1))}
                  </ul>
                )}
              </li>
            );
          })}
          {tree.loose.length > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setLooseOpen((v) => !v)}
                aria-expanded={looseOpen}
                className={`${rowBase} pl-1.5 ${rowState(false)}`}
              >
                <span className="grid place-items-center w-4 text-faint">
                  {looseOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </span>
                <span className="folder-dot" style={{ background: 'hsl(var(--faint))' }} aria-hidden />
                <span className="flex-1">Other tags</span>
                <span className="text-xs text-muted-foreground tabular-nums font-normal">{tree.loose.length}</span>
              </button>
              {looseOpen && <ul className="space-y-px">{tree.loose.map((t) => tagRow(t, 1))}</ul>}
            </li>
          )}
        </ul>
        <p className="px-4 pt-3 text-[11.5px] leading-relaxed text-muted-foreground">
          Click a folder to see everything inside it. <kbd className="font-mono text-[10.5px] border border-input rounded px-1">Ctrl</kbd>
          +click adds it to the current filter.
        </p>
      </div>
    </aside>
  );
}
