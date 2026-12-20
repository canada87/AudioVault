import React, { useId, useState } from 'react';
import { Check } from 'lucide-react';
import type { ContactInput } from '../api/contacts';
import { Button } from './ui';

interface ContactFormProps {
  initial?: Partial<ContactInput>;
  submitLabel: string;
  pending?: boolean;
  error?: string | null;
  // Shown above the fields, e.g. a warning that edits affect several projects.
  hint?: string;
  onSubmit: (values: ContactInput) => void;
  onCancel: () => void;
}

export default function ContactForm({
  initial,
  submitLabel,
  pending = false,
  error,
  hint,
  onSubmit,
  onCancel,
}: ContactFormProps): React.ReactElement {
  const [name, setName] = useState(initial?.name ?? '');
  const [role, setRole] = useState(initial?.role ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  // Several forms can be on screen at once (project page), so ids must be unique.
  const id = useId();

  const canSubmit = name.trim().length > 0 && !pending;

  const submit = (): void => {
    if (!canSubmit) return;
    // The backend turns blank optional fields into null; send them as-is.
    onSubmit({ name, role, email, phone, notes });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-3"
    >
      {hint && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">{hint}</p>
      )}
      <div className="space-y-1">
        <label htmlFor={`${id}-name`} className="field-label">
          Name <span className="text-destructive" aria-hidden>*</span>
        </label>
        <input
          id={`${id}-name`}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoFocus
          className="field-input"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor={`${id}-role`} className="field-label">Role</label>
          <input id={`${id}-role`} type="text" value={role} onChange={(e) => setRole(e.target.value)} className="field-input" />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-phone`} className="field-label">Mobile</label>
          <input id={`${id}-phone`} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="field-input" />
        </div>
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-email`} className="field-label">Email</label>
        <input id={`${id}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-notes`} className="field-label">Notes</label>
        <textarea
          id={`${id}-notes`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="field-input resize-y"
        />
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" variant="primary" disabled={!canSubmit} loading={pending} icon={Check}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
