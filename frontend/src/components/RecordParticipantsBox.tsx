import React, { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react';
import { patchRecord } from '../api/records';
import type { AudioRecord } from '../api/records';
import { fetchContacts } from '../api/contacts';
import { Avatar, popoverClass, useDismiss } from './ui';

interface RecordParticipantsBoxProps {
  record: AudioRecord;
}

// People who took part in one recording, picked from the existing contacts. They also show up as
// contacts of every project that includes the recording.
export default function RecordParticipantsBox({ record }: RecordParticipantsBoxProps): React.ReactElement {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);

  const { data: allContacts = [] } = useQuery({ queryKey: ['contacts'], queryFn: fetchContacts });

  const mutation = useMutation({
    mutationFn: (contactIds: number[]) => patchRecord(record.id, { contactIds }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['record', record.id], updated);
      void queryClient.invalidateQueries({ queryKey: ['records'] });
      void queryClient.invalidateQueries({ queryKey: ['project-contacts'] });
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
  });

  const currentIds = record.participants.map((p) => p.id);
  const q = search.trim().toLowerCase();
  const candidates = allContacts.filter(
    (c) => !currentIds.includes(c.id) && (!q || [c.name, c.email].some((f) => f?.toLowerCase().includes(q))),
  );

  const add = (id: number): void => {
    setSearch('');
    mutation.mutate([...currentIds, id]);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {record.participants.map((p) => (
        <span key={p.id} title={p.email ?? undefined} className="inline-flex items-center gap-1.5 rounded-full bg-muted pl-0.5 pr-1 py-0.5 text-[13px]">
          <Avatar name={p.name} size={22} />
          {p.name}
          <button
            type="button"
            onClick={() => mutation.mutate(currentIds.filter((id) => id !== p.id))}
            disabled={mutation.isPending}
            className="grid place-items-center w-[18px] h-[18px] rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-50 cursor-pointer"
            aria-label={`Remove ${p.name}`}
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      <div ref={ref} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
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
                  onKeyDown={(e) => e.key === 'Enter' && candidates[0] && add(candidates[0].id)}
                  placeholder="Search contacts"
                  aria-label="Search contacts"
                  className="flex-1 bg-transparent outline-none text-[13.5px]"
                />
              </label>
            </div>
            <div className="max-h-60 overflow-auto py-1">
              {candidates.length === 0 ? (
                <p className="px-3 py-2.5 text-sm text-muted-foreground">
                  {allContacts.length === 0 ? 'No contacts yet. Add them in Contacts.' : 'No matching contact.'}
                </p>
              ) : (
                candidates.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => add(c.id)}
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
          </div>
        )}
      </div>
      {mutation.error && <p className="w-full text-xs text-destructive">{mutation.error.message}</p>}
    </div>
  );
}
