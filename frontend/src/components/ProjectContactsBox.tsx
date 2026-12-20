import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Loader2, Mail, Pencil, Phone, Plus, UserPlus, Users, X } from 'lucide-react';
import {
  addProjectContact,
  fetchContacts,
  fetchProjectContacts,
  patchContact,
  removeProjectContact,
} from '../api/contacts';
import type { ContactInput, ProjectContact } from '../api/contacts';
import ContactForm from './ContactForm';
import { Avatar, Button, Card, IconButton, Segmented } from './ui';

interface ProjectContactsBoxProps {
  projectId: number;
}

type AddMode = 'existing' | 'new';

// Contacts of one project. Local to the app: never used to generate reports.
export default function ProjectContactsBox({ projectId }: ProjectContactsBoxProps): React.ReactElement {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [addMode, setAddMode] = useState<AddMode>('existing');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: projectContacts = [], isLoading } = useQuery({
    queryKey: ['project-contacts', projectId],
    queryFn: () => fetchProjectContacts(projectId),
  });

  // Only needed to pick an existing contact.
  const { data: allContacts } = useQuery({
    queryKey: ['contacts'],
    queryFn: fetchContacts,
    enabled: adding,
  });

  const invalidate = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['project-contacts', projectId] });
    void queryClient.invalidateQueries({ queryKey: ['contacts'] });
  };

  const closeAdd = (): void => {
    setAdding(false);
    setSearch('');
    setError(null);
  };

  const addMutation = useMutation({
    mutationFn: (body: Parameters<typeof addProjectContact>[1]) => addProjectContact(projectId, body),
    onSuccess: () => { closeAdd(); invalidate(); },
    onError: (e: Error) => setError(e.message),
  });

  const editMutation = useMutation({
    mutationFn: ({ id, values }: { id: number; values: ContactInput }) => patchContact(id, values),
    onSuccess: () => { setEditingId(null); setError(null); invalidate(); },
    onError: (e: Error) => setError(e.message),
  });

  const removeMutation = useMutation({
    mutationFn: (contactId: number) => removeProjectContact(projectId, contactId),
    onSuccess: invalidate,
    onError: (e: Error) => setError(e.message),
  });

  // Only manual links count: an inherited contact can still be pinned by hand.
  const linkedIds = new Set(projectContacts.filter((c) => c.manual).map((c) => c.id));
  const q = search.trim().toLowerCase();
  const candidates = (allContacts ?? []).filter(
    (c) =>
      !linkedIds.has(c.id) &&
      (!q || [c.name, c.role, c.email].some((field) => field?.toLowerCase().includes(q))),
  );
  // With nobody to pick from, "New" is the only useful tab (decided only once the list has loaded).
  const noExisting = allContacts !== undefined && allContacts.every((c) => linkedIds.has(c.id));
  const effectiveMode: AddMode = noExisting ? 'new' : addMode;

  const renderContact = (c: ProjectContact): React.ReactElement => {
    const otherProjects = c.projects.filter((p) => p.id !== projectId);

    if (editingId === c.id) {
      return (
        <li key={c.id} className="py-3">
          <ContactForm
            initial={c}
            submitLabel="Save"
            pending={editMutation.isPending}
            error={error}
            hint={
              otherProjects.length > 0
                ? `Also in ${otherProjects.length} other project${otherProjects.length === 1 ? '' : 's'}: changes apply everywhere.`
                : undefined
            }
            onSubmit={(values) => editMutation.mutate({ id: c.id, values })}
            onCancel={() => { setEditingId(null); setError(null); }}
          />
        </li>
      );
    }

    const source = c.manual
      ? c.recordings.length > 0
        ? `Added by hand, also in ${c.recordings.length} recording${c.recordings.length === 1 ? '' : 's'}`
        : 'Added by hand'
      : `From ${c.recordings.length} recording${c.recordings.length === 1 ? '' : 's'}`;

    return (
      <li key={c.id} className="group flex items-start gap-2.5 py-2">
        <Avatar name={c.name} size={30} />
        <div className="flex-1 min-w-0">
          <div className="text-[13.5px] font-medium text-foreground leading-tight">{c.name}</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {c.role && <>{c.role} · </>}
            <span title={c.recordings.map((r) => r.name).join(', ') || undefined}>{source}</span>
          </div>
          {(c.email || c.phone) && (
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs text-muted-foreground">
              {c.email && (
                <a href={`mailto:${c.email}`} className="flex items-center gap-1 hover:text-foreground break-all cursor-pointer">
                  <Mail className="w-3 h-3 shrink-0" aria-hidden />
                  {c.email}
                </a>
              )}
              {c.phone && (
                <a href={`tel:${c.phone}`} className="flex items-center gap-1 hover:text-foreground cursor-pointer">
                  <Phone className="w-3 h-3 shrink-0" aria-hidden />
                  {c.phone}
                </a>
              )}
            </div>
          )}
          {c.notes && <p className="mt-1 text-xs text-muted-foreground whitespace-pre-wrap">{c.notes}</p>}
          {c.recordings.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Recording{c.recordings.length === 1 ? '' : 's'}: {c.recordings.map((r) => r.name).join(', ')}
            </p>
          )}
          {otherProjects.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Also in:{' '}
              {otherProjects.map((p, i) => (
                <React.Fragment key={p.id}>
                  {i > 0 && ', '}
                  <Link to={`/projects/${p.id}`} className="underline hover:text-foreground">
                    {p.title}
                  </Link>
                </React.Fragment>
              ))}
            </p>
          )}
        </div>
        <div className="flex shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <IconButton
            label={`Edit ${c.name}`}
            icon={Pencil}
            onClick={() => { setEditingId(c.id); setError(null); }}
            className="!w-7 !h-7"
          />
          {c.manual && (
            <IconButton
              label={`Remove ${c.name} from this project (the contact is kept)`}
              icon={X}
              tone="danger"
              onClick={() => removeMutation.mutate(c.id)}
              disabled={removeMutation.isPending}
              className="!w-7 !h-7"
            />
          )}
        </div>
      </li>
    );
  };

  return (
    <Card className="p-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-foreground">
          People{projectContacts.length > 0 && <span className="font-normal text-muted-foreground"> · {projectContacts.length}</span>}
        </span>
        {!adding && (
          <Button
            variant="ghost"
            size="sm"
            icon={Plus}
            onClick={() => { setAdding(true); setAddMode('existing'); setError(null); }}
            className="!h-7 -mr-1"
          >
            Add
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground mt-0.5 mb-2">
        Linked by hand or as participants of its included recordings — never used in the report.
      </p>

      {isLoading ? (
        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" aria-label="Loading contacts" />
      ) : projectContacts.length === 0 && !adding ? (
        <p className="text-xs text-muted-foreground py-2">
          No people yet. Add someone, or tag recordings with participants to see them here.
        </p>
      ) : (
        <ul className="divide-y divide-border">{projectContacts.map(renderContact)}</ul>
      )}

      {adding && (
        <div className="mt-3 rounded-lg border border-border bg-background p-3 space-y-3">
          {!noExisting && (
            <Segmented
              label="Add an existing or a new contact"
              value={effectiveMode}
              onChange={(mode) => { setAddMode(mode); setError(null); }}
              options={[
                { value: 'existing', label: <span className="flex items-center gap-1"><Users className="w-3 h-3" aria-hidden />Existing</span> },
                { value: 'new', label: <span className="flex items-center gap-1"><UserPlus className="w-3 h-3" aria-hidden />New</span> },
              ]}
            />
          )}

          {effectiveMode === 'existing' ? (
            <div className="space-y-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search contacts..."
                aria-label="Search contacts"
                autoFocus
                className="field-input"
              />
              <ul className="max-h-48 overflow-auto divide-y divide-border rounded-lg border border-border bg-card">
                {candidates.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => addMutation.mutate({ contact_id: c.id })}
                      disabled={addMutation.isPending}
                      className="w-full flex items-center gap-2.5 text-left px-2.5 py-2 hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Avatar name={c.name} size={24} />
                      <span className="min-w-0">
                        <span className="block text-[13px] text-foreground">
                          {c.name}
                          {c.role && <span className="text-muted-foreground"> · {c.role}</span>}
                        </span>
                        {c.projects.length > 0 && (
                          <span className="block text-xs text-muted-foreground truncate">
                            In: {c.projects.map((p) => p.title).join(', ')}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
                {allContacts === undefined ? (
                  <li className="px-2.5 py-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" aria-label="Loading contacts" />
                  </li>
                ) : (
                  candidates.length === 0 && (
                    <li className="px-2.5 py-2 text-xs text-muted-foreground">No matching contact.</li>
                  )
                )}
              </ul>
              {error && <p className="text-xs text-destructive">{error}</p>}
              <div className="flex justify-end">
                <Button size="sm" onClick={closeAdd}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <ContactForm
              submitLabel="Add contact"
              pending={addMutation.isPending}
              error={error}
              onSubmit={(values) => addMutation.mutate({ contact: values })}
              onCancel={closeAdd}
            />
          )}
        </div>
      )}

      {!adding && error && editingId === null && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </Card>
  );
}
