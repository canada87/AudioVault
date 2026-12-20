import React, { useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Loader2,
  Plus,
  FolderKanban,
  Folder,
  FolderInput,
  Inbox,
  Pencil,
  Trash2,
  Check,
  X,
  Search,
  RefreshCw,
  AlertTriangle,
  MoreHorizontal,
} from 'lucide-react';
import { format } from 'date-fns';
import { fetchProjects, createProject, patchProject, emptyTagQuery, tagQueryHasTags } from '../api/projects';
import type { ProjectSummary, TagQueryGroup } from '../api/projects';
import {
  fetchProjectFolders,
  createProjectFolder,
  renameProjectFolder,
  deleteProjectFolder,
} from '../api/projectFolders';
import type { ProjectFolder } from '../api/projectFolders';
import { fetchTags } from '../api/tags';
import type { TagWithCount } from '../api/tags';
import TagQueryBuilder, { RuleText } from '../components/TagQueryBuilder';
import ConfirmDialog from '../components/ConfirmDialog';
import { Button, Card, EmptyState, IconButton, MenuItem, PageHeader, popoverClass, useDismiss } from '../components/ui';

const ALL = 'all';
const NO_FOLDER = 'none';

const fmtDay = (ts: number): string => format(new Date(ts * 1000), 'MMM d, yyyy');

interface ProjectCardProps {
  project: ProjectSummary;
  folders: ProjectFolder[];
  allTags: TagWithCount[];
  onOpen: () => void;
  onMove: (folderId: number | null) => void;
  moving: boolean;
}

function ProjectCard({ project, folders, allTags, onOpen, onMove, moving }: ProjectCardProps): React.ReactElement {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuOpen, () => setMenuOpen(false), menuRef);
  const folderName = folders.find((f) => f.id === project.folder_id)?.name ?? 'No folder';

  return (
    <Card className="group relative flex flex-col gap-2 p-4 cursor-pointer transition-shadow hover:border-input hover:shadow-[0_6px_18px_-10px_rgba(0,0,0,0.2)]">
      {/* The whole card opens the project; the menu below stops propagation. */}
      <div
        role="link"
        tabIndex={0}
        aria-label={`Open project ${project.title}`}
        onClick={onOpen}
        onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
        className="absolute inset-0 rounded-xl"
      />
      <div className="flex items-center gap-2 min-h-8">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
          <Folder className="w-3.5 h-3.5 shrink-0" aria-hidden />
          <span className="truncate">{folderName}</span>
        </span>
        <span className="ml-auto" />
        {project.pending_count > 0 && (
          <span className="shrink-0 rounded-full bg-primary-soft text-primary text-[11.5px] font-semibold px-2 py-0.5">
            {project.pending_count} new meeting{project.pending_count === 1 ? '' : 's'}
          </span>
        )}
        <div ref={menuRef} className="relative z-10 -mr-1.5">
          <IconButton
            label={`Actions for ${project.title}`}
            icon={MoreHorizontal}
            active={menuOpen}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={moving}
            onClick={() => setMenuOpen((v) => !v)}
            className="!w-7 !h-7"
          />
          {menuOpen && (
            <div role="menu" aria-label="Move to project folder" className={`${popoverClass} right-0 top-full mt-1 w-56 py-1`}>
              <div className="section-label px-3 pt-1.5 pb-1">Move to project folder</div>
              {[{ id: null as number | null, name: 'No folder' }, ...folders].map((f) => (
                <MenuItem
                  key={f.id ?? 'none'}
                  icon={f.id === null ? Inbox : Folder}
                  onClick={() => { setMenuOpen(false); if (f.id !== project.folder_id) onMove(f.id); }}
                  hint={f.id === project.folder_id ? <Check className="w-4 h-4 text-primary" aria-label="current" /> : undefined}
                >
                  {f.name}
                </MenuItem>
              ))}
            </div>
          )}
        </div>
      </div>

      <h3 className="font-serif text-[21px] font-medium leading-snug text-foreground">{project.title}</h3>
      <RuleText text={project.tag_query_text} allTags={allTags} className="text-xs" />
      <p className="text-[13px] leading-relaxed text-muted-foreground line-clamp-3">
        {project.has_report
          ? `${project.included_count} meeting${project.included_count === 1 ? '' : 's'} in the report${
              project.report_period_start && project.report_period_end
                ? `, ${fmtDay(project.report_period_start)} – ${fmtDay(project.report_period_end)}`
                : ''
            }.`
          : 'No report yet.'}
      </p>

      <div className="mt-auto pt-2 border-t border-border flex items-center gap-1.5 text-xs text-muted-foreground">
        {moving ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <RefreshCw className="w-3.5 h-3.5" aria-hidden />}
        {project.last_generated_at ? `Updated ${format(new Date(project.last_generated_at * 1000), 'MMM d, HH:mm')}` : 'Never generated'}
        {project.last_error && (
          <span className="ml-auto flex items-center gap-1 text-destructive" title={`Last generation failed: ${project.last_error}`}>
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden />
            Failed
          </span>
        )}
      </div>
    </Card>
  );
}

function SideRow({
  active,
  icon: Icon,
  label,
  count,
  muted = false,
  onClick,
  children,
}: {
  active: boolean;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  count: number;
  muted?: boolean;
  onClick: () => void;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div
      className={`group flex items-center mx-1.5 rounded-lg text-[13.5px] transition-colors ${
        active ? 'bg-card text-foreground font-semibold shadow-[0_0_0_1px_hsl(var(--input))]' : 'text-foreground/85 hover:bg-muted'
      }`}
    >
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'true' : undefined}
        className={`flex flex-1 min-w-0 items-center gap-2 pl-3 pr-2 py-1.5 text-left rounded-lg cursor-pointer ${muted ? 'text-muted-foreground' : ''}`}
      >
        <Icon className="w-4 h-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{label}</span>
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
      </button>
      {children && (
        <div className="flex shrink-0 pr-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          {children}
        </div>
      )}
    </div>
  );
}

export default function ProjectsPage(): React.ReactElement {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [newProjectFolder, setNewProjectFolder] = useState<number | null>(null);
  const [tagQuery, setTagQuery] = useState<TagQueryGroup>(emptyTagQuery());
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  // Which list is shown: all projects, one project folder (its id) or the loose ones.
  const [view, setView] = useState<string>(ALL);
  const [showFolderForm, setShowFolderForm] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<ProjectFolder | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
  });

  const { data: folders = [] } = useQuery({
    queryKey: ['project-folders'],
    queryFn: fetchProjectFolders,
  });

  const { data: allTags = [] } = useQuery({
    queryKey: ['tags'],
    queryFn: fetchTags,
  });

  const refreshAll = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['projects'] });
    void queryClient.invalidateQueries({ queryKey: ['project-folders'] });
  };

  const createMutation = useMutation({
    mutationFn: createProject,
    onSuccess: (project) => {
      setShowForm(false);
      setTitle('');
      setNewProjectFolder(null);
      setTagQuery(emptyTagQuery());
      setError(null);
      refreshAll();
      navigate(`/projects/${project.id}`);
    },
    onError: (e: Error) => setError(e.message),
  });

  const moveMutation = useMutation({
    mutationFn: ({ id, folderId }: { id: number; folderId: number | null }) =>
      patchProject(id, { folder_id: folderId }),
    onSuccess: (_data, { id }) => {
      setFolderError(null);
      refreshAll();
      void queryClient.invalidateQueries({ queryKey: ['project', id] });
    },
    onError: (e: Error) => setFolderError(e.message),
  });

  const createFolderMutation = useMutation({
    mutationFn: createProjectFolder,
    onSuccess: () => {
      setFolderName('');
      setShowFolderForm(false);
      setFolderError(null);
      refreshAll();
    },
    onError: (e: Error) => setFolderError(e.message),
  });

  const renameFolderMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => renameProjectFolder(id, name),
    onSuccess: () => {
      setRenamingId(null);
      setFolderError(null);
      refreshAll();
    },
    onError: (e: Error) => setFolderError(e.message),
  });

  const deleteFolderMutation = useMutation({
    mutationFn: (id: number) => deleteProjectFolder(id),
    onSuccess: (_data, id) => {
      setConfirmDeleteFolder(null);
      setFolderError(null);
      if (view === String(id)) setView(ALL);
      refreshAll();
    },
    onError: (e: Error) => {
      setConfirmDeleteFolder(null);
      setFolderError(e.message);
    },
  });

  const canCreate = title.trim().length > 0 && tagQueryHasTags(tagQuery);

  const handleCreate = (): void => {
    if (!canCreate) return;
    createMutation.mutate({ title: title.trim(), tag_query: tagQuery, folder_id: newProjectFolder });
  };

  const openForm = (): void => {
    // Pre-select the folder being viewed, so a new project lands where the user is looking.
    if (!showForm) setNewProjectFolder(view !== ALL && view !== NO_FOLDER ? Number(view) : null);
    setShowForm((v) => !v);
  };

  const searching = search.trim().length > 0;

  const visibleProjects = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return projects;
    return projects.filter(
      (p) => p.title.toLowerCase().includes(needle) || p.tag_query_text.toLowerCase().includes(needle),
    );
  }, [projects, search]);

  const countIn = (key: string): number =>
    visibleProjects.filter((p) => (p.folder_id != null ? String(p.folder_id) : NO_FOLDER) === key).length;

  const shownProjects =
    view === ALL
      ? visibleProjects
      : visibleProjects.filter((p) => (p.folder_id != null ? String(p.folder_id) : NO_FOLDER) === view);

  const viewTitle =
    view === ALL ? 'Projects' : view === NO_FOLDER ? 'No folder' : folders.find((f) => String(f.id) === view)?.name ?? 'Projects';

  const submitRename = (folder: ProjectFolder): void => {
    const name = renameDraft.trim();
    if (!name) return;
    if (name === folder.name) {
      setRenamingId(null);
      return;
    }
    renameFolderMutation.mutate({ id: folder.id, name });
  };

  return (
    <div className="flex h-full min-h-0">
      {/* Project folders — not the same thing as tag folders */}
      <aside className="w-[220px] shrink-0 border-r border-border flex flex-col min-h-0">
        <div className="flex items-center justify-between pl-4 pr-2 pt-4 pb-1.5">
          <span className="section-label">Project folders</span>
          <IconButton
            label="New project folder"
            icon={Plus}
            active={showFolderForm}
            onClick={() => { setShowFolderForm((v) => !v); setFolderError(null); }}
            className="!w-7 !h-7"
          />
        </div>

        <nav className="flex-1 overflow-auto pb-4 space-y-0.5" aria-label="Project folders">
          {showFolderForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (folderName.trim()) createFolderMutation.mutate(folderName.trim());
              }}
              className="mx-2 mb-1.5 space-y-1.5"
            >
              <input
                type="text"
                autoFocus
                value={folderName}
                onChange={(e) => { setFolderName(e.target.value); setFolderError(null); }}
                onKeyDown={(e) => { if (e.key === 'Escape') { setShowFolderForm(false); setFolderName(''); } }}
                placeholder="Folder name..."
                aria-label="New project folder name"
                maxLength={100}
                className="field-input !py-1.5"
              />
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => { setShowFolderForm(false); setFolderName(''); setFolderError(null); }}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  type="submit"
                  loading={createFolderMutation.isPending}
                  disabled={!folderName.trim()}
                >
                  Create
                </Button>
              </div>
            </form>
          )}

          <SideRow
            active={view === ALL}
            icon={Inbox}
            label="All projects"
            count={visibleProjects.length}
            onClick={() => setView(ALL)}
          />

          {folders.map((folder) =>
            renamingId === folder.id ? (
              <form
                key={folder.id}
                onSubmit={(e) => { e.preventDefault(); submitRename(folder); }}
                className="flex items-center gap-0.5 mx-1.5 pl-1"
              >
                <input
                  type="text"
                  autoFocus
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setRenamingId(null); }}
                  maxLength={100}
                  aria-label="Folder name"
                  className="field-input !py-1 !px-2 min-w-0 flex-1"
                />
                <IconButton
                  label="Save folder name"
                  icon={Check}
                  type="submit"
                  disabled={!renameDraft.trim() || renameFolderMutation.isPending}
                  className="!w-7 !h-7"
                />
                <IconButton label="Cancel rename" icon={X} onClick={() => setRenamingId(null)} className="!w-7 !h-7" />
              </form>
            ) : (
              <SideRow
                key={folder.id}
                active={view === String(folder.id)}
                icon={Folder}
                label={folder.name}
                count={searching ? countIn(String(folder.id)) : folder.project_count}
                onClick={() => setView(String(folder.id))}
              >
                <IconButton
                  label={`Rename folder ${folder.name}`}
                  icon={Pencil}
                  onClick={() => { setRenamingId(folder.id); setRenameDraft(folder.name); setFolderError(null); }}
                  className="!w-6 !h-6"
                />
                <IconButton
                  label={`Delete folder ${folder.name}`}
                  icon={Trash2}
                  tone="danger"
                  onClick={() => setConfirmDeleteFolder(folder)}
                  className="!w-6 !h-6"
                />
              </SideRow>
            ),
          )}

          {folders.length > 0 && (
            <SideRow
              active={view === NO_FOLDER}
              icon={Folder}
              label="No folder"
              muted
              count={countIn(NO_FOLDER)}
              onClick={() => setView(NO_FOLDER)}
            />
          )}

          {folders.length === 0 && !showFolderForm && (
            <p className="px-4 pt-2 text-xs text-muted-foreground">
              Group projects into folders with <b className="font-semibold">+</b>. These are separate from tag folders.
            </p>
          )}
          {folderError && <p className="px-4 pt-2 text-xs text-destructive">{folderError}</p>}
        </nav>
      </aside>

      <div className="flex-1 min-w-0 overflow-auto">
        <PageHeader
          title={viewTitle}
          subtitle={
            view === ALL
              ? 'Recordings grouped by tag, with a report the LLM keeps up to date.'
              : `${shownProjects.length} project${shownProjects.length === 1 ? '' : 's'}${searching ? ' matching' : ''}`
          }
          actions={
            <>
              {projects.length > 0 && (
                <label className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" aria-hidden />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by title or tags..."
                    aria-label="Search projects by title or tags"
                    className="field-input !pl-8 w-64"
                  />
                </label>
              )}
              <Button variant="primary" icon={showForm ? X : Plus} onClick={openForm} aria-expanded={showForm}>
                {showForm ? 'Close' : 'New project'}
              </Button>
            </>
          }
        />

        <div className="px-8 pb-8 space-y-5">
          {showForm && (
            <Card className="p-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
                <div className="space-y-1.5">
                  <label htmlFor="new-project-title" className="field-label">Title</label>
                  <input
                    id="new-project-title"
                    type="text"
                    autoFocus
                    value={title}
                    onChange={(e) => { setTitle(e.target.value); setError(null); }}
                    placeholder="Project title..."
                    className="field-input"
                  />
                </div>
                {folders.length > 0 && (
                  <div className="space-y-1.5">
                    <label htmlFor="new-project-folder" className="field-label">Project folder</label>
                    <select
                      id="new-project-folder"
                      value={newProjectFolder ?? ''}
                      onChange={(e) => setNewProjectFolder(e.target.value === '' ? null : parseInt(e.target.value, 10))}
                      className="field-input cursor-pointer"
                    >
                      <option value="">No folder</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="section-label">Include recordings that match</div>
                <TagQueryBuilder
                  value={tagQuery}
                  onChange={(q) => { setTagQuery(q); setError(null); }}
                  allTags={allTags}
                />
              </div>

              {error && <p className="text-sm text-destructive">{error}</p>}

              <div className="flex justify-end gap-2">
                <Button onClick={() => setShowForm(false)}>Cancel</Button>
                <Button
                  variant="primary"
                  icon={Plus}
                  loading={createMutation.isPending}
                  onClick={handleCreate}
                  disabled={!canCreate}
                >
                  Create project
                </Button>
              </div>
            </Card>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-14">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading projects" />
            </div>
          ) : projects.length === 0 ? (
            <Card>
              <EmptyState icon={FolderKanban} title="No projects yet">
                A project collects every recording with some tags and keeps a running report of them. Start with “New
                project”.
              </EmptyState>
            </Card>
          ) : shownProjects.length === 0 ? (
            <Card>
              {searching ? (
                <EmptyState icon={Search} title={`No projects match “${search.trim()}”`}>
                  {view === ALL ? 'Try another title or tag name.' : 'Try another search, or look in All projects.'}
                </EmptyState>
              ) : (
                <EmptyState icon={FolderInput} title="Empty folder">
                  Use the menu on a project card to move it here.
                </EmptyState>
              )}
            </Card>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
              {shownProjects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  folders={folders}
                  allTags={allTags}
                  onOpen={() => navigate(`/projects/${project.id}`)}
                  onMove={(folderId) => moveMutation.mutate({ id: project.id, folderId })}
                  moving={moveMutation.isPending && moveMutation.variables?.id === project.id}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteFolder !== null}
        title={`Delete folder "${confirmDeleteFolder?.name ?? ''}"?`}
        description="Only the folder is removed. Its projects are kept and move back to 'No folder'."
        confirmLabel="Delete folder"
        destructive
        onConfirm={() => confirmDeleteFolder && deleteFolderMutation.mutate(confirmDeleteFolder.id)}
        onCancel={() => setConfirmDeleteFolder(null)}
      />
    </div>
  );
}
