import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isToday, isYesterday } from 'date-fns';
import {
  ArrowDownUp,
  AudioLines,
  Calendar,
  Check,
  CheckSquare,
  Mic,
  PanelLeft,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { deleteAudio, fetchRecords, triggerTranscribe } from '../api/records';
import type { AudioRecord } from '../api/records';
import { fetchTags } from '../api/tags';
import { fetchStats } from '../api/stats';
import { fetchContacts } from '../api/contacts';
import ConfirmDialog from '../components/ConfirmDialog';
import { usePlayer } from '../components/Player';
import StatusBadge from '../components/StatusBadge';
import TagPill from '../components/TagPill';
import { formatDuration } from '../components/DurationDisplay';
import SourcesPane from '../components/recordings/SourcesPane';
import SearchBar from '../components/recordings/SearchBar';
import RecordDetail from './RecordDetail';
import { Button, EmptyState, popoverClass, useDismiss } from '../components/ui';
import { useAppStore } from '../store/useAppStore';
import { buildTagTree, canUseAllMode, expandTokens } from '../lib/tags';
import { deleteAudioWarning, previewLine, recordTitle } from '../lib/records';

const PAGE_SIZE = 20;

const SORTS = [
  { by: 'recorded_at', order: 'desc', label: 'Newest first' },
  { by: 'recorded_at', order: 'asc', label: 'Oldest first' },
  { by: 'original_name', order: 'asc', label: 'Name A–Z' },
  { by: 'original_name', order: 'desc', label: 'Name Z–A' },
  { by: 'status', order: 'asc', label: 'Status' },
] as const;

function dayLabel(d: Date): string {
  if (isToday(d)) return `Today · ${format(d, 'EEE d MMM')}`;
  if (isYesterday(d)) return `Yesterday · ${format(d, 'EEE d MMM')}`;
  return format(d, 'EEE d MMM yyyy');
}

function Popover({
  label,
  icon: Icon,
  active,
  children,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
  children: (close: () => void) => React.ReactNode;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 cursor-pointer hover:text-foreground ${
          active ? 'text-primary font-medium' : ''
        }`}
      >
        <Icon className="w-3.5 h-3.5" aria-hidden />
        {label}
      </button>
      {open && <div className={`${popoverClass} right-0 top-full mt-1.5`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export default function RecordingsPage(): React.ReactElement {
  const navigate = useNavigate();
  const match = useMatch('/recordings/:id');
  const selectedId = match ? Number(match.params.id) : null;

  const {
    searchQuery, statusFilter, tagFilter, tagFilterMode, contactFilter, dateFrom, dateTo, sortBy, sortOrder,
    setSearchQuery, setStatusFilter, setTagFilter, setTagFilterMode, setContactFilter, setDateFrom, setDateTo, setSortBy, setSortOrder,
  } = useAppStore();

  const queryClient = useQueryClient();
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);
  const [page, setPage] = useState(1);
  const [selectMode, setSelectMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<number>>(new Set());
  const [transcribingBatch, setTranscribingBatch] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const player = usePlayer();
  // Recordings whose audio is about to be deleted (one from its row, or the selection).
  const [audioToDelete, setAudioToDelete] = useState<AudioRecord[]>([]);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    setPage(1);
    setCheckedIds(new Set());
  }, [debouncedSearch, statusFilter, tagFilter, tagFilterMode, contactFilter, dateFrom, dateTo, sortBy, sortOrder]);

  const { data: allTags = [] } = useQuery({ queryKey: ['tags'], queryFn: fetchTags });
  const tree = useMemo(() => buildTagTree(allTags), [allTags]);
  const { data: stats } = useQuery({ queryKey: ['stats'], queryFn: fetchStats, refetchInterval: 10_000 });

  const { data: contacts = [] } = useQuery({ queryKey: ['contacts'], queryFn: fetchContacts });

  const tagIds = expandTokens(tagFilter, tree);
  // Folder tokens can only be OR-ed (see lib/tags.ts canUseAllMode).
  const effectiveMode = canUseAllMode(tagFilter) ? tagFilterMode : 'or';
  // "#name" is a tag lookup in progress, not a title search.
  const titleSearch = debouncedSearch.trim().startsWith('#') ? '' : debouncedSearch.trim();

  const { data, isLoading } = useQuery({
    queryKey: ['records', page, titleSearch, statusFilter, tagIds.join(','), effectiveMode, contactFilter.join(','), dateFrom, dateTo, sortBy, sortOrder],
    queryFn: () =>
      fetchRecords({
        page,
        limit: PAGE_SIZE,
        search: titleSearch || undefined,
        status: statusFilter || undefined,
        tags: tagIds.length > 0 ? tagIds.join(',') : undefined,
        tagMode: tagIds.length > 1 ? effectiveMode : undefined,
        contacts: contactFilter.join(',') || undefined,
        // dateTo is a plain YYYY-MM-DD; push it to end-of-day (UTC, matching dateFrom's
        // UTC-midnight parsing) so records made anywhere during that day are included.
        dateFrom: dateFrom || undefined,
        dateTo: dateTo ? `${dateTo}T23:59:59.999Z` : undefined,
        sortBy,
        sortOrder,
      }),
    // Wait for the tag tree before expanding folder tokens into ids.
    enabled: tagFilter.length === 0 || allTags.length > 0,
    refetchInterval: 5000,
  });

  const records = data?.data ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const onTagToken = (token: string, additive: boolean): void => {
    if (!additive) {
      setTagFilter(tagFilter.length === 1 && tagFilter[0] === token ? [] : [token]);
      return;
    }
    setTagFilter(tagFilter.includes(token) ? tagFilter.filter((t) => t !== token) : [...tagFilter, token]);
  };

  const openRecord = (id: number): void => {
    if (selectMode) {
      toggleCheck(id);
      return;
    }
    navigate(`/recordings/${id}`);
  };

  const toggleCheck = (id: number): void =>
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleBatchTranscribe = async (): Promise<void> => {
    setTranscribingBatch(true);
    for (const id of checkedIds) {
      try {
        await triggerTranscribe(id);
      } catch (_e) {
        // continue with remaining
      }
    }
    setCheckedIds(new Set());
    setTranscribingBatch(false);
    void queryClient.invalidateQueries({ queryKey: ['records'] });
  };

  const checkedWithAudio = records.filter((r) => checkedIds.has(r.id) && !r.audio_deleted && r.status !== 'transcribing');

  const handleDeleteAudio = async (): Promise<void> => {
    const targets = audioToDelete;
    setAudioToDelete([]);
    let failed = 0;
    for (const { id } of targets) {
      if (player.track?.id === id) player.stop();
      try {
        await deleteAudio(id);
      } catch (_e) {
        failed++;
      }
      void queryClient.invalidateQueries({ queryKey: ['record', id] });
    }
    setAudioError(failed > 0 ? `Could not delete ${failed} audio file${failed === 1 ? '' : 's'}.` : null);
    setCheckedIds(new Set());
    void queryClient.invalidateQueries({ queryKey: ['records'] });
  };

  // Group the page by day, keeping the server order.
  const groups: { label: string; items: AudioRecord[] }[] = [];
  for (const r of records) {
    const label = sortBy === 'recorded_at' ? dayLabel(new Date(r.recorded_at * 1000)) : '';
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(r);
    else groups.push({ label, items: [r] });
  }

  const sortLabel = SORTS.find((s) => s.by === sortBy && s.order === sortOrder)?.label ?? 'Sort';
  const dateLabel =
    dateFrom || dateTo
      ? `${dateFrom ? format(new Date(dateFrom), 'd MMM') : '…'} – ${dateTo ? format(new Date(dateTo), 'd MMM') : '…'}`
      : 'Any date';

  const sources = (
    <SourcesPane
      tree={tree}
      stats={stats}
      statusFilter={statusFilter}
      onStatus={(s) => {
        setStatusFilter(s);
        setShowSources(false);
      }}
      tagFilter={tagFilter}
      onTagToken={(t, add) => {
        onTagToken(t, add);
        if (!add) setShowSources(false);
      }}
    />
  );

  return (
    <div className="flex h-full min-h-0">
      {/* Views + tag folders: docked on wide screens, a drawer below xl */}
      <div className="hidden xl:flex">{sources}</div>
      {showSources && (
        <div className="xl:hidden fixed inset-0 z-40 flex" role="dialog" aria-label="Views and tags">
          <div className="flex bg-background shadow-2xl">{sources}</div>
          <button type="button" className="flex-1 bg-stone-900/40" aria-label="Close" onClick={() => setShowSources(false)} />
        </div>
      )}

      {/* Inbox */}
      <section
        className={`w-full md:w-[390px] shrink-0 flex-col min-h-0 border-r border-border bg-background ${
          selectedId !== null ? 'hidden md:flex' : 'flex'
        }`}
        aria-label="Recordings"
      >
        <div className="px-3.5 pt-3 pb-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowSources(true)}
              className="xl:hidden grid place-items-center w-10 h-10 rounded-[10px] border border-input bg-card text-muted-foreground cursor-pointer"
              aria-label="Show views and tags"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <div className="flex-1 min-w-0">
              <SearchBar
                tree={tree}
                query={searchQuery}
                onQuery={setSearchQuery}
                tokens={tagFilter}
                onTokens={setTagFilter}
                mode={effectiveMode}
                onMode={setTagFilterMode}
                contacts={contacts}
                people={contactFilter}
                onPeople={setContactFilter}
              />
            </div>
          </div>
          <div className="flex items-center gap-1 pt-2 text-xs text-muted-foreground">
            <span className="tabular-nums pl-0.5 min-w-0 truncate">
              {data ? `${total} recording${total === 1 ? '' : 's'}` : ' '}
            </span>
            <span className="ml-auto" />
            <Popover label={dateLabel} icon={Calendar} active={!!(dateFrom || dateTo)}>
              {(close) => (
                <div className="p-3 w-64 space-y-2.5">
                  <label className="block">
                    <span className="field-label">From</span>
                    <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className="field-input mt-1" />
                  </label>
                  <label className="block">
                    <span className="field-label">To</span>
                    <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className="field-input mt-1" />
                  </label>
                  <div className="flex justify-between pt-1">
                    <Button size="sm" variant="ghost" disabled={!dateFrom && !dateTo} onClick={() => { setDateFrom(''); setDateTo(''); }}>
                      Clear
                    </Button>
                    <Button size="sm" onClick={close}>Done</Button>
                  </div>
                </div>
              )}
            </Popover>
            <Popover label={sortLabel} icon={ArrowDownUp}>
              {(close) => (
                <div className="py-1 w-44" role="menu">
                  {SORTS.map((s) => {
                    const on = s.by === sortBy && s.order === sortOrder;
                    return (
                      <button
                        key={s.label}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        onClick={() => { setSortBy(s.by); setSortOrder(s.order); close(); }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-[13px] text-left text-foreground hover:bg-muted cursor-pointer"
                      >
                        <Check className={`w-3.5 h-3.5 ${on ? '' : 'invisible'}`} aria-hidden />
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </Popover>
            <button
              type="button"
              onClick={() => { setSelectMode((v) => !v); setCheckedIds(new Set()); }}
              aria-pressed={selectMode}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 cursor-pointer hover:text-foreground ${selectMode ? 'text-primary font-medium' : ''}`}
            >
              <CheckSquare className="w-3.5 h-3.5" aria-hidden />
              {selectMode ? 'Done' : 'Select'}
            </button>
          </div>
        </div>

        {selectMode && (
          <div className="flex items-center gap-2 px-3.5 py-2 bg-foreground text-background text-[12.5px]">
            <b className="font-semibold whitespace-nowrap">{checkedIds.size} selected</b>
            <Button
              size="sm"
              icon={Mic}
              loading={transcribingBatch}
              disabled={checkedIds.size === 0}
              onClick={() => void handleBatchTranscribe()}
              className="!bg-background !text-foreground !border-0"
            >
              Transcribe
            </Button>
            <Button
              size="sm"
              icon={Trash2}
              disabled={checkedWithAudio.length === 0}
              onClick={() => setAudioToDelete(checkedWithAudio)}
              title="Delete the audio files of the selected recordings on this page"
              className="!bg-background !text-destructive !border-0"
            >
              Audio ({checkedWithAudio.length})
            </Button>
            <button
              type="button"
              title="Select or clear the recordings on this page"
              className="ml-auto underline whitespace-nowrap cursor-pointer"
              onClick={() =>
                setCheckedIds((prev) =>
                  records.every((r) => prev.has(r.id)) ? new Set() : new Set(records.map((r) => r.id)),
                )
              }
            >
              {records.length > 0 && records.every((r) => checkedIds.has(r.id)) ? 'None' : 'This page'}
            </button>
          </div>
        )}

        {audioError && (
          <p role="alert" className="px-3.5 py-2 text-xs text-destructive">{audioError}</p>
        )}

        <div className="flex-1 overflow-auto">
          {isLoading ? (
            <ul className="p-4 space-y-4" aria-label="Loading">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="space-y-2 animate-pulse">
                  <div className="h-3.5 w-2/3 rounded bg-muted" />
                  <div className="h-3 w-full rounded bg-muted" />
                </li>
              ))}
            </ul>
          ) : records.length === 0 ? (
            <EmptyState icon={AudioLines} title="No recordings here">
              {tagFilter.length || contactFilter.length || statusFilter || searchQuery || dateFrom || dateTo
                ? 'Try removing a filter.'
                : 'Use “Scan for new” to pick up files from the audio folder.'}
            </EmptyState>
          ) : (
            groups.map((g, gi) => (
              <div key={`${g.label}-${gi}`}>
                {g.label && <div className="section-label px-4 pt-3.5 pb-1">{g.label}</div>}
                <ul>
                  {g.items.map((r) => {
                    const { base, title } = recordTitle(r);
                    const checked = checkedIds.has(r.id);
                    const selected = r.id === selectedId;
                    return (
                      <li key={r.id} className="group relative">
                        {/* checkbox is its own control so it works outside select mode too */}
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => { setSelectMode(true); toggleCheck(r.id); }}
                          aria-label={`Select ${title ?? base}`}
                          className={`absolute left-3.5 top-[15px] w-[15px] h-[15px] accent-[hsl(var(--primary))] cursor-pointer ${
                            selectMode || checked ? '' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => openRecord(r.id)}
                          aria-current={selected ? 'true' : undefined}
                          className={`w-full text-left pl-10 pr-4 py-2.5 border-l-[3px] cursor-pointer transition-colors ${
                            selected ? 'bg-card border-primary' : 'border-transparent hover:bg-muted'
                          }`}
                        >
                          <span className="flex items-baseline justify-between gap-2">
                            <span className={`truncate ${title ? 'font-semibold text-[14px]' : 'font-mono text-[12.5px] font-medium text-foreground/80'}`}>
                              {title ?? base}
                            </span>
                            <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                              {format(new Date(r.recorded_at * 1000), 'HH:mm')} · {formatDuration(r.duration_seconds)}
                            </span>
                          </span>
                          <span className="text-[13px] text-muted-foreground mt-0.5 leading-normal line-clamp-2">{previewLine(r)}</span>
                          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 min-h-[22px] pr-[94px]">
                            {r.status !== 'done' && <StatusBadge status={r.status} percent={r.transcription_progress?.percent} />}
                            {r.tags.map((t) => (
                              <TagPill key={t.id} tag={t} mini />
                            ))}
                            <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
                              {r.participants?.length > 0 && (
                                <span className="inline-flex items-center gap-1" title={r.participants.map((p) => p.name).join(', ')}>
                                  <Users className="w-3.5 h-3.5" aria-hidden />
                                  {r.participants.length}
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                        {/* outside the row button (no nested buttons); the row keeps this corner free with pr-[94px] */}
                        {r.audio_deleted ? (
                          <span className="absolute right-4 bottom-2.5 h-[22px] inline-flex items-center gap-1 text-xs text-muted-foreground pointer-events-none">
                            <VolumeX className="w-3.5 h-3.5" aria-hidden /> No audio
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAudioToDelete([r])}
                            disabled={r.status === 'transcribing'}
                            title={r.status === 'transcribing' ? 'Audio in use: transcribing' : 'Delete the audio file…'}
                            aria-label={`Delete the audio of ${title ?? base}`}
                            className="absolute right-4 bottom-2.5 h-[22px] inline-flex items-center gap-1 rounded-full border border-input bg-card px-2 text-xs font-medium text-success cursor-pointer enabled:hover:text-destructive enabled:hover:border-destructive disabled:cursor-not-allowed"
                          >
                            <Volume2 className="w-3.5 h-3.5" aria-hidden /> Audio
                            {r.status !== 'transcribing' && <Trash2 className="w-3 h-3 text-muted-foreground" aria-hidden />}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between px-3.5 py-2 border-t border-border text-xs text-muted-foreground">
            <span className="tabular-nums">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            <span className="flex gap-1.5">
              <Button size="sm" variant="ghost" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Prev
              </Button>
              <Button size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Next
              </Button>
            </span>
          </div>
        )}
      </section>

      {/* Reader */}
      <section className={`flex-1 min-w-0 bg-card ${selectedId === null ? 'hidden md:block' : ''}`} aria-label="Recording">
        {selectedId !== null ? (
          <RecordDetail key={selectedId} recordId={selectedId} onClose={() => navigate('/')} />
        ) : (
          <div className="h-full grid place-items-center">
            <EmptyState icon={AudioLines} title="Pick a recording">
              Its summary, transcript and tags open here.
            </EmptyState>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={audioToDelete.length > 0}
        title={
          audioToDelete.length === 1
            ? `Delete the audio of “${recordTitle(audioToDelete[0]).title ?? recordTitle(audioToDelete[0]).base}”?`
            : `Delete the audio of ${audioToDelete.length} recordings?`
        }
        description={deleteAudioWarning(audioToDelete)}
        confirmLabel="Delete audio"
        destructive
        onConfirm={() => void handleDeleteAudio()}
        onCancel={() => setAudioToDelete([])}
      />
    </div>
  );
}
