import React, { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import {
  ArrowLeft,
  Download,
  FileText,
  Info,
  Loader2,
  Mic,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Tag as TagIcon,
  Trash2,
  Users,
  VolumeX,
} from 'lucide-react';
import { format } from 'date-fns';
import {
  fetchRecord,
  patchRecord,
  deleteAudio,
  deleteRecord,
  triggerTranscribe,
  triggerSummarize,
  getExportUrl,
} from '../api/records';
import type { AudioRecord, Tag } from '../api/records';
import { fetchTags, createTag } from '../api/tags';
import type { TagWithCount } from '../api/tags';
import StatusBadge from '../components/StatusBadge';
import TagPill from '../components/TagPill';
import TagPicker from '../components/TagPicker';
import { formatDuration } from '../components/DurationDisplay';
import ConfirmDialog from '../components/ConfirmDialog';
import RecordParticipantsBox from '../components/RecordParticipantsBox';
import { Button, CopyButton, IconButton, MenuItem, popoverClass, useDismiss } from '../components/ui';
import { usePlayer } from '../components/Player';
import { useAppStore } from '../store/useAppStore';
import { recordTitle } from '../lib/records';

interface RecordDetailProps {
  recordId: number;
  onClose: () => void;
}

type TabId = 'summary' | 'transcription' | 'info';

export default function RecordDetail({ recordId, onClose }: RecordDetailProps): React.ReactElement {
  const queryClient = useQueryClient();
  const setTagFilter = useAppStore((s) => s.setTagFilter);
  const player = usePlayer();
  const [activeTab, setActiveTab] = useState<TabId>('summary');
  const [renaming, setRenaming] = useState(false);
  const [suffix, setSuffix] = useState('');
  const [pickingTags, setPickingTags] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  const { data: record, isLoading } = useQuery({
    queryKey: ['record', recordId],
    queryFn: () => fetchRecord(recordId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status === 'transcribing' || status === 'processing') return 3000;
      return false;
    },
  });

  const { data: allTags = [] } = useQuery({ queryKey: ['tags'], queryFn: fetchTags });

  const invalidateLists = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['records'] });
    void queryClient.invalidateQueries({ queryKey: ['stats'] });
  };

  const renameMutation = useMutation({
    mutationFn: (value: string) => patchRecord(recordId, { suffix: value }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['record', recordId] });
      invalidateLists();
      setRenaming(false);
    },
  });

  const tagsMutation = useMutation({
    mutationFn: (tagIds: number[]) => patchRecord(recordId, { tagIds }),
    onMutate: async (newTagIds) => {
      // Cancel in-flight refetches so they don't overwrite our optimistic update
      await queryClient.cancelQueries({ queryKey: ['record', recordId] });
      const previous = queryClient.getQueryData<AudioRecord>(['record', recordId]);
      // Optimistically update the cache so subsequent tag operations see current state
      queryClient.setQueryData<AudioRecord>(['record', recordId], (old) => {
        if (!old) return old;
        const newTags = newTagIds
          .map((id) => queryClient.getQueryData<TagWithCount[]>(['tags'])?.find((t) => t.id === id))
          .filter((t): t is TagWithCount => t !== undefined);
        return { ...old, tags: newTags };
      });
      return { previous };
    },
    onError: (_err, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(['record', recordId], context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['record', recordId] });
      void queryClient.invalidateQueries({ queryKey: ['records'] });
      void queryClient.invalidateQueries({ queryKey: ['tags'] });
    },
  });

  const transcribeMutation = useMutation({
    mutationFn: () => triggerTranscribe(recordId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['record', recordId] });
      invalidateLists();
    },
  });

  const summarizeMutation = useMutation({
    mutationFn: () => triggerSummarize(recordId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['record', recordId] });
      void queryClient.invalidateQueries({ queryKey: ['limits'] });
      invalidateLists();
    },
  });

  const deleteAudioMutation = useMutation({
    mutationFn: () => deleteAudio(recordId),
    onSuccess: () => {
      if (player.track?.id === recordId) player.stop();
      void queryClient.invalidateQueries({ queryKey: ['record', recordId] });
      invalidateLists();
    },
  });

  const deleteRecordMutation = useMutation({
    mutationFn: () => deleteRecord(recordId),
    onSuccess: () => {
      if (player.track?.id === recordId) player.stop();
      invalidateLists();
      onClose();
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }

  if (!record) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">Recording not found.</p>
      </div>
    );
  }

  const currentTagIds = record.tags.map((t) => t.id);
  const toggleTag = (tag: TagWithCount): void => {
    tagsMutation.mutate(
      currentTagIds.includes(tag.id) ? currentTagIds.filter((id) => id !== tag.id) : [...currentTagIds, tag.id],
    );
  };
  const removeTag = (id: number): void => tagsMutation.mutate(currentTagIds.filter((t) => t !== id));
  const createAndAdd = async (name: string, parentId: number | null): Promise<void> => {
    const tag = await createTag(name, parentId);
    await queryClient.invalidateQueries({ queryKey: ['tags'] });
    tagsMutation.mutate([...(queryClient.getQueryData<AudioRecord>(['record', recordId])?.tags.map((t) => t.id) ?? currentTagIds), tag.id]);
  };
  const filterByTag = (tag: Tag): void => setTagFilter([String(tag.id)]);

  const { base, title } = recordTitle(record);
  const recordedDate = new Date(record.recorded_at * 1000);
  const busy = ['transcribing', 'processing'].includes(record.status);
  const hasAudio = !record.audio_deleted;
  const canTranscribe = hasAudio && !busy && !transcribeMutation.isPending;
  const canSummarize = !!record.transcription && record.remaining_today !== 0 && !busy && !summarizeMutation.isPending;
  const left = record.remaining_today !== undefined ? ` · ${record.remaining_today} left` : '';
  const isCurrent = player.track?.id === record.id;
  const actionError = transcribeMutation.error ?? summarizeMutation.error ?? deleteAudioMutation.error ?? deleteRecordMutation.error;

  // One visible action: whatever moves this recording forward.
  const primary = !record.transcription
    ? hasAudio && (
        <Button size="sm" variant="primary" icon={Mic} loading={transcribeMutation.isPending} disabled={!canTranscribe} onClick={() => transcribeMutation.mutate()}>
          Transcribe now
        </Button>
      )
    : (
        <Button
          size="sm"
          variant={record.summary ? 'secondary' : 'primary'}
          icon={Sparkles}
          loading={summarizeMutation.isPending}
          disabled={!canSummarize}
          onClick={() => summarizeMutation.mutate()}
          title={record.remaining_today === 0 ? 'No LLM calls left today' : undefined}
        >
          {record.summary ? 'Summarize again' : 'Summarize now'}
          <span className="opacity-70 font-normal">{left}</span>
        </Button>
      );

  const askDelete = (kind: 'audio' | 'record'): void => {
    setMenuOpen(false);
    setConfirmDialog(
      kind === 'audio'
        ? {
            open: true,
            title: 'Delete audio file?',
            description: 'The audio file will be permanently deleted. Transcription and summary will be preserved.',
            onConfirm: () => {
              deleteAudioMutation.mutate();
              setConfirmDialog((d) => ({ ...d, open: false }));
            },
          }
        : {
            open: true,
            title: 'Delete record?',
            description:
              'This will permanently delete the record, audio file, transcription, and summary. This action cannot be undone.',
            onConfirm: () => {
              deleteRecordMutation.mutate();
              setConfirmDialog((d) => ({ ...d, open: false }));
            },
          },
    );
  };

  const tabs: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'summary', label: 'Summary', icon: Sparkles },
    { id: 'transcription', label: 'Transcript', icon: FileText },
    { id: 'info', label: 'Info', icon: Info },
  ];

  return (
    <div className="h-full overflow-auto">
      <article className="max-w-[720px] mx-auto px-6 md:px-11 pt-6 pb-16">
        {/* meta + actions */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[12.5px] text-muted-foreground">
          <button type="button" onClick={onClose} className="md:hidden inline-flex items-center gap-1 hover:text-foreground cursor-pointer">
            <ArrowLeft className="w-4 h-4" aria-hidden /> Back
          </button>
          <span>{format(recordedDate, 'EEE d MMM yyyy · HH:mm')}</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">{formatDuration(record.duration_seconds)}</span>
          <StatusBadge status={record.status} />
          <div className="ml-auto flex items-center gap-1.5">
            {hasAudio ? (
              <Button size="sm" icon={isCurrent && player.playing ? Pause : Play} onClick={() => player.playRecord(record)}>
                {isCurrent && player.playing ? 'Pause' : 'Play'}
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs" title="The audio file was deleted">
                <VolumeX className="w-3.5 h-3.5" aria-hidden /> No audio
              </span>
            )}
            {primary}
            <div ref={menuRef} className="relative">
              <IconButton label="More actions" icon={MoreHorizontal} active={menuOpen} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} />
              {menuOpen && (
                <div role="menu" className={`${popoverClass} right-0 top-full mt-1.5 w-60 py-1.5`}>
                  {hasAudio && (
                    <MenuItem icon={Mic} disabled={!canTranscribe} onClick={() => { setMenuOpen(false); transcribeMutation.mutate(); }}>
                      {record.transcription ? 'Transcribe again' : 'Transcribe now'}
                    </MenuItem>
                  )}
                  <MenuItem
                    icon={Sparkles}
                    disabled={!canSummarize}
                    hint={record.remaining_today !== undefined ? `${record.remaining_today} left` : undefined}
                    onClick={() => { setMenuOpen(false); summarizeMutation.mutate(); }}
                  >
                    {record.summary ? 'Summarize again' : 'Summarize now'}
                  </MenuItem>
                  <a
                    role="menuitem"
                    href={getExportUrl(record.id)}
                    download
                    onClick={() => setMenuOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-[13.5px] text-foreground hover:bg-muted"
                  >
                    <Download className="w-4 h-4" aria-hidden />
                    Export Markdown
                  </a>
                  <MenuItem icon={Pencil} onClick={() => { setMenuOpen(false); setSuffix(title ?? ''); setRenaming(true); }}>
                    Rename
                  </MenuItem>
                  <div className="my-1.5 border-t border-border" />
                  {hasAudio && (
                    <MenuItem icon={VolumeX} tone="danger" disabled={deleteAudioMutation.isPending} onClick={() => askDelete('audio')}>
                      Delete audio file…
                    </MenuItem>
                  )}
                  <MenuItem icon={Trash2} tone="danger" disabled={deleteRecordMutation.isPending} onClick={() => askDelete('record')}>
                    Delete recording…
                  </MenuItem>
                </div>
              )}
            </div>
          </div>
        </div>

        {actionError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {actionError.message}
          </p>
        )}

        {/* title / rename */}
        {renaming ? (
          <form
            className="mt-3.5 mb-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (suffix.trim()) renameMutation.mutate(suffix.trim());
            }}
          >
            <label htmlFor="rename" className="field-label">
              Title
            </label>
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-primary ring-[3px] ring-primary/15 bg-card px-2.5 py-1.5">
              <span className="font-mono text-[12.5px] text-muted-foreground whitespace-nowrap">{base}</span>
              <input
                id="rename"
                autoFocus
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)}
                placeholder="Meeting title"
                className="flex-1 min-w-0 bg-transparent outline-none text-[14px] font-medium"
              />
              <Button size="sm" variant="ghost" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" type="submit" loading={renameMutation.isPending} disabled={!suffix.trim()}>
                Save
              </Button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              The date part stays: it is how AudioVault knows when the meeting happened.
            </p>
            {renameMutation.error && <p className="mt-1 text-xs text-destructive">{renameMutation.error.message}</p>}
          </form>
        ) : (
          <>
            <h2 className="mt-2.5 mb-1 flex items-baseline gap-2.5 font-serif text-[34px] font-medium leading-[1.15] tracking-[-0.01em] text-foreground">
              {title ?? <span className="font-mono text-[24px] text-foreground/80">{base}</span>}
              <IconButton
                label="Rename"
                icon={Pencil}
                onClick={() => {
                  setSuffix(title ?? '');
                  setRenaming(true);
                }}
                className="!w-7 !h-7 text-faint"
              />
            </h2>
            <p className="font-mono text-[11.5px] text-muted-foreground break-all">{record.display_name ?? record.original_name}</p>
          </>
        )}

        {/* properties */}
        <dl className="grid grid-cols-[92px_1fr] items-start gap-x-3 gap-y-2.5 py-3.5 mt-2 border-b border-border text-[13px]">
          <dt className="flex items-center gap-1.5 pt-0.5 text-muted-foreground">
            <TagIcon className="w-3.5 h-3.5" aria-hidden /> Tags
          </dt>
          <dd className="relative flex flex-wrap items-center gap-1.5">
            {record.tags.map((tag) => (
              <TagPill key={tag.id} tag={tag} onRemove={removeTag} onClick={filterByTag} />
            ))}
            <button
              type="button"
              onClick={() => setPickingTags((v) => !v)}
              aria-expanded={pickingTags}
              className={`inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-[2px] text-[12.5px] cursor-pointer ${
                pickingTags ? 'border-solid border-primary text-primary bg-primary-soft' : 'border-input text-muted-foreground hover:text-foreground'
              }`}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden /> Tag
            </button>
            {pickingTags && (
              <TagPicker
                allTags={allTags}
                selectedIds={currentTagIds}
                onToggle={toggleTag}
                onCreate={createAndAdd}
                onClose={() => setPickingTags(false)}
              />
            )}
            {tagsMutation.error && <span className="w-full text-xs text-destructive">{tagsMutation.error.message}</span>}
          </dd>
          <dt className="flex items-center gap-1.5 pt-0.5 text-muted-foreground">
            <Users className="w-3.5 h-3.5" aria-hidden /> People
          </dt>
          <dd>
            <RecordParticipantsBox record={record} />
          </dd>
        </dl>

        {record.status === 'transcribing' && (
          <div className="mt-4 rounded-lg bg-muted p-3 space-y-2" aria-live="polite">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> Transcribing…
              </span>
              {record.transcription_progress && record.transcription_progress.totalChunks > 1 && (
                <span className="font-medium tabular-nums">
                  {record.transcription_progress.percent}%
                  <span className="text-xs text-muted-foreground ml-1">
                    (chunk {record.transcription_progress.currentChunk}/{record.transcription_progress.totalChunks})
                  </span>
                </span>
              )}
            </div>
            <div className="w-full bg-card rounded-full h-1.5 overflow-hidden">
              {record.transcription_progress && record.transcription_progress.percent > 0 ? (
                <div className="bg-blue-600 h-full rounded-full transition-all duration-500 ease-out" style={{ width: `${record.transcription_progress.percent}%` }} />
              ) : (
                <div className="h-full w-1/3 bg-blue-600 rounded-full animate-indeterminate" />
              )}
            </div>
          </div>
        )}

        {/* tabs */}
        <div role="tablist" className="flex gap-5 mt-5 mb-1 border-b border-border text-[13.5px]">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              type="button"
              id={`tab-${id}`}
              aria-selected={activeTab === id}
              aria-controls={`panel-${id}`}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 pb-2.5 -mb-px border-b-2 font-medium transition-colors cursor-pointer ${
                activeTab === id ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden />
              {label}
            </button>
          ))}
          {/* copies the raw markdown of what the active tab shows */}
          {activeTab === 'summary' && (record.summary || record.notes) && (
            <span className="ml-auto -mt-1.5">
              <CopyButton label="Copy summary" text={[record.summary, record.notes].filter(Boolean).join('\n\n')} />
            </span>
          )}
          {activeTab === 'transcription' && record.transcription && (
            <span className="ml-auto -mt-1.5">
              <CopyButton label="Copy transcript" text={record.transcription} />
            </span>
          )}
        </div>

        <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`} className="pt-2">
          {activeTab === 'summary' &&
            (record.summary || record.notes ? (
              <div className="reading">
                {record.summary && <ReactMarkdown>{record.summary}</ReactMarkdown>}
                {record.notes && (
                  <div className="mt-6">
                    <ReactMarkdown>{record.notes}</ReactMarkdown>
                  </div>
                )}
              </div>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">
                {record.status === 'processing'
                  ? 'The summary is being written…'
                  : record.transcription
                    ? 'No summary yet. Use “Summarize now”, or wait for the next automatic run.'
                    : 'No summary yet: it comes after the transcription.'}
              </p>
            ))}

          {activeTab === 'transcription' &&
            (record.transcription ? (
              <div className="font-serif text-[17px] leading-[1.75] text-foreground whitespace-pre-wrap">{record.transcription}</div>
            ) : record.status !== 'transcribing' ? (
              <p className="py-6 text-sm text-muted-foreground">No transcription yet.</p>
            ) : null)}

          {activeTab === 'info' && (
            <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-2.5 py-2 text-sm">
              <dt className="text-muted-foreground">Original name</dt>
              <dd className="font-mono text-xs break-all pt-0.5">{record.original_name}</dd>
              <dt className="text-muted-foreground">Recorded</dt>
              <dd>{format(recordedDate, 'PPpp')}</dd>
              <dt className="text-muted-foreground">Duration</dt>
              <dd className="tabular-nums">{formatDuration(record.duration_seconds)}</dd>
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                <StatusBadge status={record.status} />
              </dd>
              <dt className="text-muted-foreground">Audio file</dt>
              <dd>{hasAudio ? 'Available' : 'Deleted'}</dd>
              {record.transcribed_at && (
                <>
                  <dt className="text-muted-foreground">Transcribed</dt>
                  <dd>{format(new Date(record.transcribed_at * 1000), 'PPpp')}</dd>
                </>
              )}
              {record.processed_at && (
                <>
                  <dt className="text-muted-foreground">Summarized</dt>
                  <dd>{format(new Date(record.processed_at * 1000), 'PPpp')}</dd>
                </>
              )}
            </dl>
          )}
        </div>
      </article>

      <ConfirmDialog
        {...confirmDialog}
        destructive
        confirmLabel="Delete"
        onCancel={() => setConfirmDialog((d) => ({ ...d, open: false }))}
      />
    </div>
  );
}
