import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Users, X } from 'lucide-react';
import { patchRecord } from '../api/records';
import type { AudioRecord } from '../api/records';
import { fetchContacts } from '../api/contacts';

interface RecordParticipantsBoxProps {
  record: AudioRecord;
}

// People who took part in one recording, picked from the existing contacts. They also show up as
// contacts of every project that includes the recording.
export default function RecordParticipantsBox({ record }: RecordParticipantsBoxProps): React.ReactElement {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  const { data: allContacts = [] } = useQuery({ queryKey: ['contacts'], queryFn: fetchContacts });

  const mutation = useMutation({
    mutationFn: (contactIds: number[]) => patchRecord(record.id, { contactIds }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['record', record.id], updated);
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
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">Participants</span>
      </div>
      {record.participants.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {record.participants.map((p) => (
            <span
              key={p.id}
              title={p.email ?? undefined}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border border-border bg-muted text-foreground"
            >
              {p.name}
              <button
                type="button"
                onClick={() => mutation.mutate(currentIds.filter((id) => id !== p.id))}
                disabled={mutation.isPending}
                className="rounded-full hover:text-destructive disabled:opacity-50"
                aria-label={`Remove ${p.name}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 200)}
          placeholder="Add participant from contacts..."
          className="w-full px-3 py-1.5 text-sm rounded-md border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {open && candidates.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-md shadow-lg z-10 max-h-48 overflow-y-auto">
            {candidates.map((c) => (
              <button
                key={c.id}
                type="button"
                onMouseDown={() => add(c.id)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors"
              >
                {c.name}
                {c.email && <span className="text-muted-foreground"> · {c.email}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      {mutation.error && <p className="text-xs text-destructive">{mutation.error.message}</p>}
    </div>
  );
}
