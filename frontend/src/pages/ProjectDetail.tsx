import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import { format } from 'date-fns';
import {
  ArrowLeft,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  AlertTriangle,
  Pencil,
  Check,
  X,
  Folder,
  ChevronDown,
  MoreHorizontal,
  Info,
  CheckCircle2,
  FileText,
  CalendarDays,
} from 'lucide-react';
import { fetchProject, generateProject, regenerateProject, deleteProject, patchProject, tagQueryHasTags } from '../api/projects';
import type { ProjectRecord, TagQueryGroup } from '../api/projects';
import { fetchTags } from '../api/tags';
import { fetchProjectFolders } from '../api/projectFolders';
import { fetchProjectDocuments } from '../api/documents';
import ConfirmDialog from '../components/ConfirmDialog';
import TagQueryBuilder, { RuleText } from '../components/TagQueryBuilder';
import ProjectContactsBox from '../components/ProjectContactsBox';
import ProjectDocumentsBox from '../components/ProjectDocumentsBox';
import { Button, Card, EmptyState, IconButton, MenuItem, popoverClass, useDismiss } from '../components/ui';

type Tab = 'report' | 'meetings' | 'documents';

function fmtDate(ts: number): string {
  return format(new Date(ts * 1000), 'MMM d, yyyy HH:mm');
}

export default function ProjectDetail(): React.ReactElement {
  const { id } = useParams<{ id: string }>();
  const projectId = parseInt(id ?? '', 10);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [showSelector, setShowSelector] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isEditingReport, setIsEditingReport] = useState(false);
  const [editedReport, setEditedReport] = useState('');
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [queryDraft, setQueryDraft] = useState<TagQueryGroup | null>(null);
  const [tab, setTab] = useState<Tab>('report');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);

  const { data: project, isLoading } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => fetchProject(projectId),
    enabled: !Number.isNaN(projectId),
  });

  const { data: allTags = [] } = useQuery({
    queryKey: ['tags'],
    queryFn: fetchTags,
  });

  const { data: folders = [] } = useQuery({
    queryKey: ['project-folders'],
    queryFn: fetchProjectFolders,
  });

  // Same query as ProjectDocumentsBox (shared cache): only used for the tab count.
  const { data: documents } = useQuery({
    queryKey: ['project-documents', projectId],
    queryFn: () => fetchProjectDocuments(projectId),
    enabled: !Number.isNaN(projectId),
  });

  const invalidate = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['projects'] });
    void queryClient.invalidateQueries({ queryKey: ['project-folders'] });
  };

  const generateMutation = useMutation({
    mutationFn: () => generateProject(projectId),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (e: Error) => setActionError(e.message),
  });

  const regenerateMutation = useMutation({
    mutationFn: (ids: number[]) => regenerateProject(projectId, ids),
    onSuccess: () => { setActionError(null); setShowSelector(false); invalidate(); },
    onError: (e: Error) => setActionError(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteProject(projectId),
    onSuccess: () => navigate('/projects'),
    onError: (e: Error) => setActionError(e.message),
  });

  const editReportMutation = useMutation({
    mutationFn: (report: string) => patchProject(projectId, { report }),
    onSuccess: () => { setActionError(null); setIsEditingReport(false); invalidate(); },
    onError: (e: Error) => setActionError(e.message),
  });

  const notesMutation = useMutation({
    mutationFn: (notes: string) => patchProject(projectId, { notes }),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (e: Error) => setActionError(e.message),
  });

  const folderMutation = useMutation({
    mutationFn: (folder_id: number | null) => patchProject(projectId, { folder_id }),
    onSuccess: () => { setActionError(null); invalidate(); },
    onError: (e: Error) => setActionError(e.message),
  });

  const editQueryMutation = useMutation({
    mutationFn: (tag_query: TagQueryGroup) => patchProject(projectId, { tag_query }),
    onSuccess: () => { setActionError(null); setQueryDraft(null); invalidate(); },
    onError: (e: Error) => setActionError(e.message),
  });

  // Initialize the notes draft once from the server, then leave it to the user —
  // later refetches (triggered by report generate/regenerate) must not clobber unsaved edits.
  useEffect(() => {
    if (project && notesDraft === null) {
      setNotesDraft(project.notes ?? '');
    }
  }, [project, notesDraft]);

  const allEligible = useMemo<ProjectRecord[]>(() => {
    if (!project) return [];
    return [...project.included, ...project.excluded, ...project.pending].sort(
      (a, b) => a.recorded_at - b.recorded_at,
    );
  }, [project]);

  const excludedIds = useMemo(() => new Set(project?.excluded.map((r) => r.id) ?? []), [project]);

  const notesDirty = notesDraft !== null && notesDraft !== (project?.notes ?? '');

  const openSelector = (): void => {
    if (!project) return;
    const defaults = new Set([...project.included, ...project.pending].map((r) => r.id));
    setSelectedIds(defaults);
    setShowSelector(true);
  };

  const toggleSelected = (recordId: number): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(recordId)) next.delete(recordId);
      else next.add(recordId);
      return next;
    });
  };

  const startEditingReport = (): void => {
    if (!project) return;
    setEditedReport(project.report ?? '');
    setIsEditingReport(true);
  };

  const cancelEditingReport = (): void => {
    setIsEditingReport(false);
    setEditedReport('');
  };

  if (Number.isNaN(projectId)) {
    return <div className="p-6 text-sm text-destructive">Invalid project id.</div>;
  }

  if (isLoading || !project) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading project" />
      </div>
    );
  }

  const pendingCount = project.pending.length;
  const tabs: { key: Tab; label: string }[] = [
    { key: 'report', label: 'Report' },
    { key: 'meetings', label: `Meetings · ${project.included.length}` },
    { key: 'documents', label: documents ? `Documents · ${documents.length}` : 'Documents' },
  ];

  return (
    <div className="bg-card min-h-full">
      <div className="flex flex-col lg:flex-row max-w-[1180px] mx-auto gap-9 px-6 lg:px-9 pt-6 pb-10">
        <div className="flex-1 min-w-0">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
            <Link to="/projects" className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer rounded">
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden />
              Projects
            </Link>
            {(folders.length > 0 || project.folder_id !== null) && (
              <>
                <span aria-hidden>/</span>
                <label className="relative inline-flex items-center gap-1 hover:text-foreground cursor-pointer">
                  <Folder className="w-3.5 h-3.5" aria-hidden />
                  <select
                    value={project.folder_id ?? ''}
                    disabled={folderMutation.isPending}
                    onChange={(e) => folderMutation.mutate(e.target.value === '' ? null : parseInt(e.target.value, 10))}
                    aria-label="Project folder"
                    className="appearance-none bg-transparent pr-4 cursor-pointer rounded focus:outline-none disabled:opacity-50"
                  >
                    <option value="">No folder</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 absolute right-0 pointer-events-none" aria-hidden />
                </label>
              </>
            )}
            <div ref={menuRef} className="relative ml-auto">
              <IconButton
                label="More actions"
                icon={MoreHorizontal}
                active={menuOpen}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              />
              {menuOpen && (
                <div role="menu" className={`${popoverClass} right-0 top-full mt-1.5 w-48 py-1`}>
                  <MenuItem icon={Trash2} tone="danger" onClick={() => { setMenuOpen(false); setConfirmDelete(true); }}>
                    Delete project
                  </MenuItem>
                </div>
              )}
            </div>
          </div>

          <h1 className="font-serif text-[34px] font-medium leading-tight tracking-[-0.01em] text-foreground mt-2.5 mb-1.5">
            {project.title}
          </h1>

          {queryDraft === null ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              <span>Recordings tagged</span>
              <RuleText text={project.tag_query_text} allTags={allTags} />
              <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setQueryDraft(project.tag_query)} className="!h-7">
                Edit rule
              </Button>
            </div>
          ) : (
            <Card className="p-4 mt-3 space-y-3">
              <div className="section-label">Include recordings that match</div>
              <TagQueryBuilder value={queryDraft} onChange={setQueryDraft} allTags={allTags} />
              <div className="flex justify-end gap-2">
                <Button icon={X} onClick={() => setQueryDraft(null)} disabled={editQueryMutation.isPending}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  icon={Check}
                  loading={editQueryMutation.isPending}
                  onClick={() => editQueryMutation.mutate(queryDraft)}
                  disabled={!tagQueryHasTags(queryDraft)}
                >
                  Save rule
                </Button>
              </div>
            </Card>
          )}

          <p className="text-[12.5px] text-muted-foreground mt-1.5">
            {project.report_period_start && project.report_period_end
              ? `Covers ${format(new Date(project.report_period_start * 1000), 'MMM d, yyyy')} – ${format(new Date(project.report_period_end * 1000), 'MMM d, yyyy')}`
              : 'No report generated yet'}
            {project.last_generated_at && ` · last generated ${fmtDate(project.last_generated_at)}`}
          </p>

          {(actionError || project.last_error) && (
            <div role="alert" className="flex items-start gap-2 mt-3.5 px-3.5 py-2.5 rounded-[10px] bg-destructive/10 text-destructive text-[13.5px]">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
              <span>{actionError ?? project.last_error}</span>
            </div>
          )}

          {/* Pending banner */}
          <div
            className={`flex flex-wrap items-center gap-3 mt-3.5 px-3.5 py-3 rounded-[10px] text-[13.5px] ${
              pendingCount > 0 ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground'
            }`}
          >
            {pendingCount > 0 ? <Info className="w-4 h-4 shrink-0" aria-hidden /> : <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />}
            <span className="flex-1 min-w-[12rem]">
              {pendingCount > 0 ? (
                <>
                  <b className="font-semibold">
                    {pendingCount} new meeting{pendingCount === 1 ? '' : 's'}
                  </b>{' '}
                  {pendingCount === 1 ? 'is' : 'are'} not in the report yet.
                </>
              ) : (
                'Report is up to date.'
              )}
            </span>
            <div className="flex gap-2 shrink-0">
              {pendingCount > 0 && (
                <Button variant="primary" size="sm" icon={RefreshCw} loading={generateMutation.isPending} onClick={() => generateMutation.mutate()}>
                  Update report
                </Button>
              )}
              <Button size="sm" icon={RotateCcw} onClick={openSelector} disabled={allEligible.length === 0}>
                Rebuild from selection…
              </Button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-6 mt-5 mb-1 border-b border-border text-[13.5px]">
            <div role="tablist" aria-label="Project content" className="flex gap-6">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={`pb-2.5 -mb-px border-b-2 font-medium transition-colors cursor-pointer ${
                    tab === t.key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {tab === 'report' && !isEditingReport && (
              <Button variant="ghost" size="sm" icon={Pencil} onClick={startEditingReport} className="ml-auto -mt-2 !h-7">
                Edit report
              </Button>
            )}
          </div>

          <div className="pt-4" role="tabpanel">
            {tab === 'report' &&
              (isEditingReport ? (
                <div className="space-y-3">
                  <textarea
                    value={editedReport}
                    onChange={(e) => setEditedReport(e.target.value)}
                    rows={20}
                    placeholder="Write the report in Markdown..."
                    aria-label="Report (Markdown)"
                    className="field-input font-mono text-[13px] leading-relaxed resize-y"
                  />
                  <div className="flex justify-end gap-2">
                    <Button icon={X} onClick={cancelEditingReport} disabled={editReportMutation.isPending}>
                      Cancel
                    </Button>
                    <Button
                      variant="primary"
                      icon={Check}
                      loading={editReportMutation.isPending}
                      onClick={() => editReportMutation.mutate(editedReport)}
                    >
                      Save report
                    </Button>
                  </div>
                </div>
              ) : project.report ? (
                <div className="reading">
                  <ReactMarkdown>{project.report}</ReactMarkdown>
                </div>
              ) : (
                <EmptyState icon={FileText} title="No report yet">
                  Click “Update report” once at least one summarized recording matches this project's rule, or write one
                  yourself with “Edit report”.
                </EmptyState>
              ))}

            {tab === 'meetings' &&
              (project.included.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No meetings in the report yet">
                  Matching recordings show up here once the report has been updated with them.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-border">
                  {[...project.included]
                    .sort((a, b) => a.recorded_at - b.recorded_at)
                    .map((r) => (
                      <li key={r.id}>
                        <Link
                          to={`/recordings/${r.id}`}
                          className="flex items-baseline gap-4 py-2.5 px-1 text-[13.5px] rounded hover:bg-background cursor-pointer group"
                        >
                          <span className="w-40 shrink-0 text-muted-foreground tabular-nums whitespace-nowrap">{fmtDate(r.recorded_at)}</span>
                          <span className="text-foreground truncate group-hover:underline">{r.display_name ?? r.original_name}</span>
                        </Link>
                      </li>
                    ))}
                </ul>
              ))}

            {/* Documents — stored locally, never used to generate reports */}
            {tab === 'documents' && <ProjectDocumentsBox projectId={projectId} />}
          </div>
        </div>

        {/* Contacts and notes — local to this project, never used to generate reports */}
        <aside className="w-full lg:w-[300px] shrink-0 flex flex-col gap-3.5 lg:sticky lg:top-6 lg:self-start lg:max-h-[calc(100vh-3rem)] lg:overflow-auto">
          <ProjectContactsBox projectId={projectId} />

          <Card className="p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-foreground">Notes</span>
              <span className={`text-xs ${notesDirty ? 'text-primary font-medium' : 'text-muted-foreground'}`}>
                {notesDirty ? 'Unsaved' : 'Saved'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 mb-2">Only for you — never used in the report.</p>
            <textarea
              value={notesDraft ?? ''}
              onChange={(e) => setNotesDraft(e.target.value)}
              rows={9}
              placeholder="Anything relevant that isn't in the meetings..."
              aria-label="Project notes"
              className="field-input text-[13px] leading-relaxed resize-y"
            />
            <div className="flex justify-end mt-2">
              <Button
                variant="primary"
                size="sm"
                icon={Check}
                loading={notesMutation.isPending}
                onClick={() => notesDraft !== null && notesMutation.mutate(notesDraft)}
                disabled={!notesDirty}
              >
                Save notes
              </Button>
            </div>
          </Card>
        </aside>
      </div>

      {/* Selection modal for "regenerate from scratch" */}
      {showSelector && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-foreground/40" onClick={() => setShowSelector(false)} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rebuild-title"
            className="relative bg-card border border-border rounded-xl shadow-[0_24px_60px_-20px_rgba(41,37,36,0.45)] p-6 w-full max-w-lg mx-4 max-h-[80vh] flex flex-col"
          >
            <h3 id="rebuild-title" className="font-serif text-[22px] font-medium text-foreground mb-1">
              Rebuild report from selection
            </h3>
            <p className="text-[13.5px] text-muted-foreground mb-3">
              Uncheck meetings to leave them out permanently. The report is rebuilt from scratch using only the
              checked meetings{project.report ? ' — any manual edits to the current report will be lost' : ''}.
            </p>
            <div className="flex-1 overflow-auto border border-border rounded-lg divide-y divide-border">
              {allEligible.map((r) => (
                <label key={r.id} className="flex items-center gap-3 px-3 py-2 text-[13.5px] cursor-pointer hover:bg-background">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(r.id)}
                    onChange={() => toggleSelected(r.id)}
                    className="w-4 h-4 rounded border-input accent-primary cursor-pointer"
                  />
                  <span className="text-muted-foreground tabular-nums whitespace-nowrap">{fmtDate(r.recorded_at)}</span>
                  <span className="text-foreground truncate flex-1">{r.display_name ?? r.original_name}</span>
                  {excludedIds.has(r.id) && !selectedIds.has(r.id) && (
                    <span className="text-xs text-muted-foreground shrink-0">excluded</span>
                  )}
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <Button onClick={() => setShowSelector(false)}>Cancel</Button>
              <Button
                variant="primary"
                loading={regenerateMutation.isPending}
                onClick={() => regenerateMutation.mutate([...selectedIds])}
                disabled={selectedIds.size === 0}
              >
                Rebuild ({selectedIds.size})
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete project "${project.title}"?`}
        description="The generated report and inclusion history will be deleted. The recordings themselves are not affected. This action cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { setConfirmDelete(false); deleteMutation.mutate(); }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
