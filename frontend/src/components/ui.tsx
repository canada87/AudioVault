import React, { useEffect } from 'react';
import { Check, Copy, Loader2, X } from 'lucide-react';

// Shared building blocks so pages stop repeating long Tailwind strings.

type Variant = 'primary' | 'secondary' | 'ghost' | 'dark' | 'danger' | 'danger-ghost';
type Size = 'sm' | 'md';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-primary-foreground border-primary hover:bg-primary/90',
  secondary: 'bg-card text-foreground border-input hover:bg-muted',
  ghost: 'bg-transparent text-muted-foreground border-transparent hover:bg-secondary hover:text-foreground',
  dark: 'bg-foreground text-background border-foreground hover:bg-foreground/90',
  danger: 'bg-destructive text-destructive-foreground border-destructive hover:bg-destructive/90',
  'danger-ghost': 'bg-transparent text-destructive border-transparent hover:bg-destructive/10',
};
const SIZES: Record<Size, string> = {
  sm: 'h-8 px-2.5 text-[12.5px] gap-1.5',
  md: 'h-9 px-3 text-[13px] gap-1.5',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: React.ComponentType<{ className?: string }>;
}

export const buttonClass = (variant: Variant = 'secondary', size: Size = 'md', extra = ''): string =>
  `inline-flex items-center justify-center whitespace-nowrap rounded-lg border font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, icon: Icon, className = '', children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} className={buttonClass(variant, size, className)} {...rest}>
      {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : Icon ? <Icon className="w-4 h-4" aria-hidden /> : null}
      {children}
    </button>
  );
});

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active?: boolean;
  tone?: 'default' | 'danger';
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon: Icon, active = false, tone = 'default', className = '', type = 'button', ...rest },
  ref,
) {
  const toneClass =
    tone === 'danger'
      ? 'text-muted-foreground hover:text-destructive hover:bg-destructive/10'
      : active
        ? 'bg-secondary text-foreground'
        : 'text-muted-foreground hover:bg-secondary hover:text-foreground';
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={`inline-grid place-items-center w-8 h-8 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${toneClass} ${className}`}
      {...rest}
    >
      <Icon className="w-4 h-4" aria-hidden />
    </button>
  );
});

/** Icon button that copies `text`; the icon turns into a check (or an X on failure) for a moment. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }): React.ReactElement {
  const [state, setState] = React.useState<'idle' | 'ok' | 'fail'>('idle');
  useEffect(() => {
    if (state === 'idle') return undefined;
    const t = setTimeout(() => setState('idle'), 1500);
    return () => clearTimeout(t);
  }, [state]);
  const copy = async () => {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(text);
      else {
        // The app is served over plain http on the LAN, where navigator.clipboard does not exist.
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('copy failed');
      }
      setState('ok');
    } catch {
      setState('fail');
    }
  };
  const icon = state === 'ok' ? Check : state === 'fail' ? X : Copy;
  const shown = state === 'ok' ? 'Copied' : state === 'fail' ? 'Copy failed' : label;
  return <IconButton label={shown} icon={icon} onClick={copy} />;
}

/** Closes a popover on outside click or Escape. */
export function useDismiss(open: boolean, onClose: () => void, ref: React.RefObject<HTMLElement>): void {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, ref]);
}

export const popoverClass = 'absolute z-30 bg-popover border border-input rounded-xl shadow-[0_18px_40px_-14px_rgba(41,37,36,0.35)]';

export function MenuItem({
  icon: Icon,
  children,
  onClick,
  disabled,
  tone = 'default',
  hint,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
  hint?: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13.5px] text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        tone === 'danger' ? 'text-destructive hover:bg-destructive/10' : 'text-foreground hover:bg-muted'
      }`}
    >
      {Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden />}
      <span className="flex-1">{children}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </button>
  );
}

/** Page header used by the non-reader pages. */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="flex flex-wrap items-end gap-4 px-8 pt-7 pb-5">
      <div className="min-w-0">
        <h1 className="font-serif text-[32px] font-medium leading-tight tracking-[-0.01em] text-foreground">{title}</h1>
        {subtitle && <p className="text-[13.5px] text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ className = '', children }: { className?: string; children: React.ReactNode }): React.ReactElement {
  return <div className={`bg-card border border-border rounded-xl ${className}`}>{children}</div>;
}

/** Segmented control, e.g. log levels or provider. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}): React.ReactElement {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex bg-muted rounded-lg p-[3px] gap-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`px-2.5 py-1 rounded-md text-[12.5px] font-medium transition-colors cursor-pointer ${
            value === o.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-2 py-14 px-6 text-muted-foreground">
      <Icon className="w-8 h-8 text-faint" aria-hidden />
      <p className="font-medium text-foreground">{title}</p>
      {children && <div className="text-sm max-w-sm">{children}</div>}
    </div>
  );
}

export function Avatar({ name, size = 24 }: { name: string; size?: number }): React.ReactElement {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className="inline-grid place-items-center rounded-full bg-primary-soft text-primary font-bold shrink-0"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {initials || '?'}
    </span>
  );
}
