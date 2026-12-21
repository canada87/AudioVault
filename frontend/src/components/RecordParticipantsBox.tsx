import React, { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AudioLines, Plus, Search, X } from 'lucide-react';
import { patchRecord } from '../api/records';
import type { AudioRecord } from '../api/records';
import { createContact, fetchContacts, patchContact } from '../api/contacts';
import type { ContactInput } from '../api/contacts';
import { fetchSettings } from '../api/settings';
import { useAppStore } from '../store/useAppStore';
import ContactForm from './ContactForm';
import { Avatar, Button, popoverClass, useDismiss } from './ui';

interface RecordParticipantsBoxProps {
  record: AudioRecord;
}

// People who took part in one recording, picked from the contacts or created here; clicking one opens its
// details. They also show up as contacts of every project that includes the recording. Whoever records
// (Settings → You) is always present and is not a contact.
export default function RecordParticipantsBox({ record }: RecordParticipantsBoxProps): React.ReactElement {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const showContactRecordings = useAppStore((s) => s.showContactRecordings);
  const [search, setSearch] = useState('');
  // One popover at a time: the picker, or the details of a contact (its id).
  const [panel, setPanel] = useState<'add' | number | null>(null);
  const open = panel === 'add';
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(panel !== null, () => setPanel(null), ref);

  const { data: allContacts = [] } = useQuery({ queryKey: ['contacts'], queryFn: fetchContacts });
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings });
  const owner = settings?.['OWNER_NAME']?.trim();

  const mutation = useMutation({
    mutationFn: (contactIds: number[]) => patchRecord(record.id, { contactIds }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['record', record.id], updated);
      void queryClient.invalidateQueries({ queryKey: ['records'] });
      void queryClient.invalidateQueries({ queryKey: ['project-contacts'] });
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
  });

  const createMutation = useMutation({
    mutationFn: (name: string) => createContact({ name, role: null, email: null, phone: null, notes: null }),
    onSuccess: (created) => add(created.id),
  });

  const editMutation = useMutation({
    mutationFn: ({ id, values }: { id: number; values: ContactInput }) => patchContact(id, values),
    onSuccess: () => {
      setPanel(null);
      for (const key of ['record', 'records', 'contacts', 'project-contacts']) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  const currentIds = record.participants.map((p) => p.id);
  const q = search.trim().toLowerCase();
  const candidates = allContacts.filter(
    (c) => !currentIds.includes(c.id) && (!q || [c.name, c.email].some((f) => f?.toLowerCase().includes(q))),
  );

  const newName = search.trim();
  const canCreate = q !== '' && !allContacts.some((c) => c.name.toLowerCase() === q);
  const busy = mutation.isPending || createMutation.isPending;

  const add = (id: number): void => {
    setSearch('');
    mutation.mutate([...currentIds, id]);
  };
  const create = (): void => {
    if (canCreate && !busy) createMutation.mutate(newName);
  };

  const contact = typeof panel === 'number' ? allContacts.find((c) => c.id === panel) : undefined;
  const error = mutation.error ?? createMutation.error;

  return (
    <div ref={ref} className="relative flex flex-wrap items-center gap-1.5">
      {owner && (
        <span title="You are in every recording (Settings → You)" className="inline-flex items-center gap-1.5 rounded-full border border-border pl-0.5 pr-2.5 py-px text-[13px]">
          <Avatar name={owner} size={22} />
          {owner}
          <span className="text-muted-foreground">you</span>
        </span>
      )}
      {record.participants.map((p) => (
        <span key={p.id} title={p.email ?? undefined} className="inline-flex items-center gap-1.5 rounded-full bg-muted pl-0.5 pr-1 py-0.5 text-[13px]">
          <button
            type="button"
            onClick={() => { editMutation.reset(); setPanel((v) => (v === p.id ? null : p.id)); }}
            aria-expanded={panel === p.id}
            className="inline-flex items-center gap-1.5 rounded-full cursor-pointer hover:text-primary"
          >
            <Avatar name={p.name} size={22} />
            {p.name}
          </button>
          <button
            type="button"
            onClick={() => { setPanel(null); mutation.mutate(currentIds.filter((id) => id !== p.id)); }}
            disabled={busy}
            className="grid place-items-center w-[18px] h-[18px] rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-50 cursor-pointer"
            aria-label={`Remove ${p.name}`}
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      <div className="relative">
        <button
          type="button"
          onClick={() => setPanel(open ? null : 'add')}
          aria-expanded={open}
          className={`inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-[2px] text-[12.5px] cursor-pointer ${
            open ? 'border-solid border-primary text-primary bg-primary-soft' : 'border-input text-muted-foreground hover:text-foreground'
          }`}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden /> Person
        </button>
        {open && (
          <div className={`${popoverClass} top-full left-0 mt-1.5 w-72`} role="dialog" aria-label="Add a participant">
            <div className="p-2.5 border-b border-border">
              <label className="flex items-center gap-2 rounded-lg border border-input px-2.5 py-1.5 focus-within:border-primary">
                <Search className="w-4 h-4 text-muted-foreground" aria-hidden />
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || busy) return;
                    if (candidates[0]) add(candidates[0].id);
                    else create();
                  }}
                  placeholder="Find or create a person"
                  aria-label="Find or create a person"
                  className="flex-1 bg-transparent outline-none text-[13.5px]"
                />
              </label>
            </div>
            <div className="max-h-60 overflow-auto py-1">
              {candidates.length === 0 ? (
                !canCreate && <p className="px-3 py-2.5 text-sm text-muted-foreground">
                  {allContacts.length === 0 ? 'No contacts yet. Type a name to create one.' : q ? 'Already in this recording.' : 'Everyone is already here. Type a name to create a person.'}
                </p>
              ) : (
                candidates.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => add(c.id)}
                    disabled={busy}
                    className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[13.5px] hover:bg-muted cursor-pointer"
                  >
                    <Avatar name={c.name} size={24} />
                    <span className="min-w-0">
                      <span className="block truncate">{c.name}</span>
                      {c.email && <span className="block truncate text-xs text-muted-foreground">{c.email}</span>}
                    </span>
                  </button>
                ))
              )}
            </div>
            {canCreate && (
              <button
                type="button"
                onClick={create}
                disabled={busy}
                className="w-full flex items-center gap-1.5 px-3 py-2 border-t border-border rounded-b-xl text-left text-[13.5px] text-primary font-medium hover:bg-muted disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden />
                <span className="truncate">Create “{newName}”</span>
              </button>
            )}
          </div>
        )}
      </div>
      {contact && (
        <div className={`${popoverClass} top-full left-0 mt-1.5 w-[340px] max-w-full p-4 space-y-3`} role="dialog" aria-label={`Contact ${contact.name}`}>
          <Button
            size="sm"
            icon={AudioLines}
            onClick={() => { showContactRecordings(contact.id); navigate('/'); }}
          >
            Show recordings ({contact.record_count})
          </Button>
          <ContactForm
            key={contact.id}
            initial={contact}
            submitLabel="Save"
            pending={editMutation.isPending}
            error={editMutation.error?.message}
            onSubmit={(values) => editMutation.mutate({ id: contact.id, values })}
            onCancel={() => setPanel(null)}
          />
        </div>
      )}
      {error && <p className="w-full text-xs text-destructive">{error.message}</p>}
    </div>
  );
}
