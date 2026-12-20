import React, { useState } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { Button, IconButton } from '../ui';

const Spinner = ({ className = '' }: { className?: string }): React.ReactElement => (
  <Loader2 className={`${className} animate-spin`} />
);

/** Inline name field used to create or rename a tag. Shows its own error under the field. */
export default function NameInput({
  initial = '',
  label,
  placeholder,
  submitLabel,
  icon: Icon,
  onSubmit,
  onCancel,
  autoFocus = false,
  className = '',
}: {
  initial?: string;
  label: string;
  placeholder?: string;
  /** Text button (e.g. "Add"); without it a check icon saves. */
  submitLabel?: string;
  icon?: React.ComponentType<{ className?: string }>;
  onSubmit: (name: string) => Promise<unknown>;
  onCancel?: () => void;
  autoFocus?: boolean;
  className?: string;
}): React.ReactElement {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    const name = value.trim();
    if (!name || busy) return;
    if (initial && name === initial.trim()) {
      onCancel?.();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name);
      setValue('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = (): void => {
    setValue('');
    setError(null);
    onCancel?.();
  };

  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          {Icon && <Icon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" aria-hidden />}
          <input
            type="text"
            autoFocus={autoFocus}
            value={value}
            aria-label={label}
            aria-invalid={error ? true : undefined}
            placeholder={placeholder}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit();
              if (e.key === 'Escape') cancel();
            }}
            className={`w-full h-8 ${Icon ? 'pl-8' : 'pl-2.5'} pr-2.5 text-[13.5px] rounded-lg border border-input bg-card placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring`}
          />
        </div>
        {submitLabel ? (
          <Button variant="primary" size="sm" loading={busy} disabled={!value.trim()} onClick={() => void submit()}>
            {submitLabel}
          </Button>
        ) : (
          <IconButton label="Save" icon={busy ? Spinner : Check} disabled={!value.trim() || busy} onClick={() => void submit()} />
        )}
        {onCancel && <IconButton label="Cancel" icon={X} onClick={cancel} />}
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive mt-1">
          {error}
        </p>
      )}
    </div>
  );
}
