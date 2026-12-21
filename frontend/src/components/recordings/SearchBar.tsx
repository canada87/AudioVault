import React, { useRef, useState } from 'react';
import { Search, Tag as TagIcon, Users, X } from 'lucide-react';
import type { Contact } from '../../api/contacts';
import type { TagWithCount } from '../../api/tags';
import type { TagTree } from '../../lib/tags';
import { canUseAllMode, folderToken, isFolderToken, tokenTagId } from '../../lib/tags';
import { familyStyle } from '../tagColors';
import { Avatar, popoverClass, useDismiss } from '../ui';

interface SearchBarProps {
  tree: TagTree;
  query: string;
  onQuery: (q: string) => void;
  tokens: string[];
  onTokens: (tokens: string[]) => void;
  mode: 'or' | 'and';
  onMode: (mode: 'or' | 'and') => void;
  contacts: Contact[];
  /** Contact ids in the filter: a recording must have all of them. */
  people: number[];
  onPeople: (ids: number[]) => void;
}

type Suggestion = { token: string; tag: TagWithCount; folder?: TagWithCount; isFolder: boolean; childCount?: number };

function Highlight({ text, q }: { text: string; q: string }): React.ReactElement {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-amber-200 rounded-sm text-inherit">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

// Title search plus tag and people filter tokens in one field. Typing suggests tags, folders and people;
// picking one turns it into a token. The text left in the field searches titles.
export default function SearchBar({ tree, query, onQuery, tokens, onTokens, mode, onMode, contacts, people, onPeople }: SearchBarProps): React.ReactElement {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [hl, setHl] = useState(0);
  useDismiss(open, () => setOpen(false), wrapRef);

  const raw = query.trim().toLowerCase();
  const q = raw.startsWith('#') ? raw.slice(1) : raw;

  const suggestions: Suggestion[] = [];
  if (q) {
    for (const f of tree.folders) {
      if (f.tag.name.toLowerCase().includes(q) && !tokens.includes(folderToken(f.tag.id))) {
        suggestions.push({ token: folderToken(f.tag.id), tag: f.tag, isFolder: true, childCount: f.children.length });
      }
      for (const c of f.children) {
        if (c.name.toLowerCase().includes(q) && !tokens.includes(String(c.id))) {
          suggestions.push({ token: String(c.id), tag: c, folder: f.tag, isFolder: false });
        }
      }
    }
    for (const t of tree.loose) {
      if (t.name.toLowerCase().includes(q) && !tokens.includes(String(t.id))) {
        suggestions.push({ token: String(t.id), tag: t, isFolder: false });
      }
    }
  }
  const shown = suggestions.slice(0, 8);
  const shownPeople = q && !raw.startsWith('#') ? contacts.filter((c) => c.name.toLowerCase().includes(q) && !people.includes(c.id)).slice(0, 5) : [];
  const optionCount = shown.length + shownPeople.length;
  const showPop = open && optionCount > 0;

  const addToken = (token: string): void => {
    onTokens([...tokens, token]);
    if (!canUseAllMode([...tokens, token])) onMode('or');
    onQuery('');
    setHl(0);
    inputRef.current?.focus();
  };

  const addPerson = (id: number): void => {
    onPeople([...people, id]);
    onQuery('');
    setHl(0);
    inputRef.current?.focus();
  };

  const removeToken = (token: string): void => onTokens(tokens.filter((t) => t !== token));

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Backspace' && query === '' && people.length > 0) {
      onPeople(people.slice(0, -1));
    } else if (e.key === 'Backspace' && query === '' && tokens.length > 0) {
      removeToken(tokens[tokens.length - 1]);
    } else if (showPop && e.key === 'ArrowDown') {
      e.preventDefault();
      setHl((h) => Math.min(h + 1, optionCount - 1));
    } else if (showPop && e.key === 'ArrowUp') {
      e.preventDefault();
      setHl((h) => Math.max(h - 1, 0));
    } else if (showPop && e.key === 'Enter') {
      e.preventDefault();
      const i = Math.min(hl, optionCount - 1);
      if (i < shown.length) addToken(shown[i].token);
      else addPerson(shownPeople[i - shown.length].id);
    }
  };

  const allAllowed = canUseAllMode(tokens);

  return (
    <div ref={wrapRef} className="relative">
      <div
        className="flex flex-wrap items-center gap-1.5 min-h-10 rounded-[10px] border border-input bg-card px-2 py-1.5 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15"
        onClick={() => inputRef.current?.focus()}
      >
        <Search className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden />
        {tokens.map((token) => {
          const tag = tree.byId.get(tokenTagId(token));
          if (!tag) return null;
          const parent = tag.parent_id != null ? tree.byId.get(tag.parent_id) : undefined;
          return (
            <span key={token} className="tag-token" style={familyStyle(tag)}>
              {isFolderToken(token) ? (
                <>
                  <span className="folder-dot !w-2 !h-2" aria-hidden />
                  {tag.name}
                  <span className="opacity-60 font-normal">· all</span>
                </>
              ) : (
                <>
                  {parent && <span className="opacity-60 font-normal">{parent.name} ›</span>}
                  {tag.name}
                </>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeToken(token);
                }}
                aria-label={`Remove filter ${tag.name}`}
                className="grid place-items-center w-4 h-4 rounded hover:bg-black/10 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          );
        })}
        {tokens.length > 1 && (
          <span className="inline-flex rounded-md border border-input overflow-hidden text-[11px] font-semibold" role="radiogroup" aria-label="Match">
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'or'}
              onClick={() => onMode('or')}
              title="Recordings with any of these tags"
              className={`px-1.5 py-0.5 cursor-pointer ${mode === 'or' ? 'bg-foreground text-background' : 'text-muted-foreground'}`}
            >
              Any
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'and'}
              disabled={!allAllowed}
              onClick={() => onMode('and')}
              title={allAllowed ? 'Recordings with all of these tags' : '"All" works with single tags only, not whole folders'}
              className={`px-1.5 py-0.5 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                mode === 'and' ? 'bg-foreground text-background' : 'text-muted-foreground'
              }`}
            >
              All
            </button>
          </span>
        )}
        {people.map((id) => {
          const name = contacts.find((c) => c.id === id)?.name ?? '…';
          return (
            <span key={`p-${id}`} className="inline-flex items-center gap-1 rounded-md bg-muted pl-1 pr-0.5 text-[12.5px] font-medium leading-5">
              <Avatar name={name} size={16} />
              {name}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPeople(people.filter((p) => p !== id));
                }}
                aria-label={`Remove filter ${name}`}
                className="grid place-items-center w-4 h-4 rounded hover:bg-black/10 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          );
        })}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            onQuery(e.target.value);
            setOpen(true);
            setHl(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={tokens.length || people.length ? 'Search titles…' : 'Search titles, tags or people'}
          aria-label="Search recordings by title, tag or person"
          aria-expanded={showPop}
          aria-controls="search-suggestions"
          role="combobox"
          className="flex-1 min-w-[90px] bg-transparent outline-none text-[13.5px] placeholder:text-muted-foreground/80"
        />
        {(query || tokens.length > 0 || people.length > 0) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuery('');
              onTokens([]);
              onPeople([]);
            }}
            aria-label="Clear search, tag and people filters"
            className="text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showPop && (
        <div id="search-suggestions" role="listbox" className={`${popoverClass} left-0 right-0 top-full mt-1.5 py-1`}>
          {shown.length > 0 && (
            <div className="section-label flex items-center gap-1.5 px-3 pt-2 pb-1">
              <TagIcon className="w-3 h-3" aria-hidden /> Tags
            </div>
          )}
          {shown.map((s, i) => (
            <button
              key={s.token}
              type="button"
              role="option"
              aria-selected={i === hl}
              onMouseEnter={() => setHl(i)}
              onClick={() => addToken(s.token)}
              style={familyStyle(s.tag)}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-[13.5px] text-left cursor-pointer ${i === hl ? 'bg-muted' : ''}`}
            >
              {s.isFolder ? <span className="folder-dot" aria-hidden /> : <span className="tag-dot !w-2 !h-2" aria-hidden />}
              <span className="flex-1 truncate">
                {s.folder && <span className="text-muted-foreground">{s.folder.name} › </span>}
                <Highlight text={s.tag.name} q={q} />
                {s.isFolder && <span className="text-xs text-muted-foreground ml-1.5">folder · {s.childCount} tags</span>}
              </span>
              {!s.isFolder && <span className="text-xs text-muted-foreground tabular-nums">{s.tag.record_count}</span>}
            </button>
          ))}
          {shownPeople.length > 0 && (
            <div className="section-label flex items-center gap-1.5 px-3 pt-2 pb-1">
              <Users className="w-3 h-3" aria-hidden /> People
            </div>
          )}
          {shownPeople.map((c, j) => {
            const i = shown.length + j;
            return (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={i === hl}
                onMouseEnter={() => setHl(i)}
                onClick={() => addPerson(c.id)}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-[13.5px] text-left cursor-pointer ${i === hl ? 'bg-muted' : ''}`}
              >
                <Avatar name={c.name} size={20} />
                <span className="flex-1 truncate">
                  <Highlight text={c.name} q={q} />
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">{c.record_count}</span>
              </button>
            );
          })}
          <div className="flex gap-3 px-3 pt-2 pb-1.5 mt-1 border-t border-border text-[11.5px] text-muted-foreground">
            <span>Enter add as filter</span>
            <span>⌫ remove last</span>
            <span>Text alone searches titles</span>
          </div>
        </div>
      )}
    </div>
  );
}
