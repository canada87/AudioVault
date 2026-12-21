import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { AudioLines, FolderKanban, Loader2, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { fetchContacts, createContact, patchContact, deleteContact } from '../api/contacts';
import type { Contact } from '../api/contacts';
import ContactForm from '../components/ContactForm';
import ConfirmDialog from '../components/ConfirmDialog';
import { Avatar, Button, EmptyState, IconButton, PageHeader } from '../components/ui';
import { useAppStore } from '../store/useAppStore';

export default function ContactsPage(): React.ReactElement {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const showContactRecordings = useAppStore((s) => s.showContactRecordings);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Contact | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: contacts = [], isLoading } = useQuery({
    queryKey: ['contacts'],
    queryFn: fetchContacts,
  });

  const invalidate = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    void queryClient.invalidateQueries({ queryKey: ['project-contacts'] });
    void queryClient.invalidateQueries({ queryKey: ['records'] });
    void queryClient.invalidateQueries({ queryKey: ['record'] });
  };

  const createMutation = useMutation({
    mutationFn: createContact,
    onSuccess: () => { setShowForm(false); setError(null); invalidate(); },
    onError: (e: Error) => setError(e.message),
  });

  const editMutation = useMutation({
    mutationFn: ({ id, values }: { id: number; values: Parameters<typeof patchContact>[1] }) => patchContact(id, values),
    onSuccess: () => { setEditingId(null); setError(null); invalidate(); },
    onError: (e: Error) => setError(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteContact,
    onSuccess: (_d, id) => {
      setConfirmDelete(null);
      if (editingId === id) setEditingId(null);
      invalidate();
    },
    onError: (e: Error) => { setConfirmDelete(null); setError(e.message); },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) =>
      [c.name, c.role, c.email, c.phone, c.notes, ...c.projects.map((p) => p.title)].some((field) =>
        field?.toLowerCase().includes(q),
      ),
    );
  }, [contacts, search]);

  const editing = editingId !== null ? contacts.find((c) => c.id === editingId) ?? null : null;
  const panelOpen = showForm || editing !== null;

  const openEdit = (id: number): void => { setEditingId(id); setShowForm(false); setError(null); };
  const openNew = (): void => { setShowForm(true); setEditingId(null); setError(null); };
  const closePanel = (): void => { setShowForm(false); setEditingId(null); setError(null); };

  return (
    <div className="flex h-full min-h-0">
      <div className={`flex-1 min-w-0 overflow-auto ${panelOpen ? 'hidden md:block' : ''}`}>
        <PageHeader
          title="Contacts"
          subtitle={`${contacts.length} ${contacts.length === 1 ? 'person' : 'people'} · link them to recordings and projects`}
          actions={
            <>
              <div className="relative w-[300px] max-w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden />
                <input
                  type="search"
                  aria-label="Search contacts"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name, role, email, phone, project"
                  className="field-input pl-9"
                />
              </div>
              <Button variant="primary" icon={Plus} onClick={openNew}>
                New contact
              </Button>
            </>
          }
        />

        <div className="px-8 pb-8">
          {error && !panelOpen && (
            <p role="alert" className="text-sm text-destructive mb-3">{error}</p>
          )}
          <div className="bg-card rounded-xl border border-border overflow-hidden">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading" />
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState icon={Users} title={contacts.length === 0 ? 'No contacts yet' : 'No contact matches your search'}>
                {contacts.length === 0
                  ? 'Add people you work with. Only the name and role of a recording’s participants are given to the LLM, for its summary.'
                  : 'Try a name, a role, an email or a project.'}
              </EmptyState>
            ) : (
              <table className="w-full text-[13.5px] border-collapse">
                <thead>
                  <tr className="text-left">
                    {['Name', 'Role', 'Email', 'Phone', 'Projects'].map((h) => (
                      <th key={h} scope="col" className="section-label px-3 py-2.5 border-b border-border first:pl-4">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => (
                    <tr
                      key={c.id}
                      tabIndex={0}
                      onClick={() => openEdit(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEdit(c.id);
                        }
                      }}
                      className={`cursor-pointer border-b border-border last:border-0 transition-colors focus-visible:ring-inset ${
                        editingId === c.id ? 'bg-primary-soft' : 'hover:bg-muted/60'
                      }`}
                    >
                      <td className="pl-4 pr-3 py-2.5">
                        <span className="flex items-center gap-2.5">
                          <Avatar name={c.name} size={30} />
                          <span className="font-medium text-foreground">{c.name}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-foreground">{c.role ?? <span className="text-faint">—</span>}</td>
                      <td className="px-3 py-2.5 text-muted-foreground break-all">
                        {c.email ? (
                          <a href={`mailto:${c.email}`} onClick={(e) => e.stopPropagation()} className="hover:text-primary hover:underline">
                            {c.email}
                          </a>
                        ) : (
                          <span className="text-faint">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                        {c.phone ? (
                          <a href={`tel:${c.phone}`} onClick={(e) => e.stopPropagation()} className="hover:text-primary hover:underline">
                            {c.phone}
                          </a>
                        ) : (
                          <span className="text-faint">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {c.projects.length === 0 ? (
                          <span className="text-faint">—</span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {c.projects.map((p) => (
                              <Link
                                key={p.id}
                                to={`/projects/${p.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full bg-secondary text-secondary-foreground hover:bg-primary-soft hover:text-primary transition-colors"
                              >
                                <FolderKanban className="w-3 h-3" aria-hidden />
                                {p.title}
                              </Link>
                            ))}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {panelOpen && (
        <aside
          aria-label={editing ? `Edit ${editing.name}` : 'New contact'}
          className="w-full md:w-[340px] shrink-0 border-l border-border bg-card overflow-auto p-5 flex flex-col gap-4"
        >
          <div className="flex items-center gap-3">
            {editing ? <Avatar name={editing.name} size={44} /> : <Avatar name="+" size={44} />}
            <div className="min-w-0 flex-1">
              <div className="font-serif text-[22px] leading-tight truncate">{editing ? editing.name : 'New contact'}</div>
              {editing && (
                <div className="text-[12.5px] text-muted-foreground">
                  {editing.projects.length === 0
                    ? 'Not linked to any project'
                    : `In ${editing.projects.length} project${editing.projects.length === 1 ? '' : 's'}`}
                </div>
              )}
            </div>
            <IconButton label="Close panel" icon={X} onClick={closePanel} />
          </div>

          {editing ? (
            <ContactForm
              key={editing.id}
              initial={editing}
              submitLabel="Save"
              pending={editMutation.isPending}
              error={error}
              hint={
                editing.projects.length > 1
                  ? `Linked to ${editing.projects.length} projects: changes apply to all of them.`
                  : undefined
              }
              onSubmit={(values) => editMutation.mutate({ id: editing.id, values })}
              onCancel={closePanel}
            />
          ) : (
            <ContactForm
              key="new"
              submitLabel="Create"
              pending={createMutation.isPending}
              error={error}
              onSubmit={(values) => createMutation.mutate(values)}
              onCancel={closePanel}
            />
          )}

          {editing && (
            <>
              <Button
                size="sm"
                icon={AudioLines}
                disabled={editing.record_count === 0}
                onClick={() => { showContactRecordings(editing.id); navigate('/'); }}
              >
                Show recordings ({editing.record_count})
              </Button>
              {editing.projects.length > 0 && (
                <div className="space-y-1.5 pt-3 border-t border-border">
                  <div className="section-label">Projects</div>
                  <ul className="space-y-0.5">
                    {editing.projects.map((p) => (
                      <li key={p.id}>
                        <Link
                          to={`/projects/${p.id}`}
                          className="flex items-center gap-2 px-2 py-1.5 -mx-2 rounded-lg text-sm text-foreground hover:bg-muted transition-colors"
                        >
                          <FolderKanban className="w-4 h-4 text-faint" aria-hidden />
                          {p.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="mt-auto pt-3 border-t border-border">
                <Button variant="danger-ghost" size="sm" icon={Trash2} onClick={() => setConfirmDelete(editing)}>
                  Delete contact
                </Button>
              </div>
            </>
          )}
        </aside>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title={`Delete contact "${confirmDelete?.name ?? ''}"?`}
        description={
          confirmDelete && confirmDelete.projects.length > 0
            ? `The contact will also be removed from ${confirmDelete.projects.length} project${confirmDelete.projects.length === 1 ? '' : 's'} (${confirmDelete.projects.map((p) => p.title).join(', ')}). This action cannot be undone.`
            : 'This action cannot be undone.'
        }
        confirmLabel="Delete"
        destructive
        onConfirm={() => confirmDelete && deleteMutation.mutate(confirmDelete.id)}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
