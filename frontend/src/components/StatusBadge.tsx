import React from 'react';
import type { AudioRecord } from '../api/records';

type Status = AudioRecord['status'];

// Dot + label: colour is never the only signal.
export const STATUS_CONFIG: Record<Status, { label: string; dot: string; busy?: boolean }> = {
  pending: { label: 'Pending', dot: 'bg-stone-400' },
  transcribing: { label: 'Transcribing', dot: 'bg-blue-600', busy: true },
  transcribed: { label: 'Transcribed', dot: 'bg-teal-600' },
  processing: { label: 'Summarizing', dot: 'bg-amber-600', busy: true },
  done: { label: 'Done', dot: 'bg-lime-600' },
  error: { label: 'Error', dot: 'bg-red-600' },
};

interface StatusBadgeProps {
  status: Status;
  className?: string;
  /** Optional transcription progress, shown as a thin bar. */
  percent?: number | null;
}

export default function StatusBadge({ status, className = '', percent }: StatusBadgeProps): React.ReactElement {
  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
        status === 'error' ? 'text-destructive' : 'text-foreground/80'
      } ${className}`}
    >
      <span className={`w-[7px] h-[7px] rounded-full ${config.dot} ${config.busy ? 'animate-pulse' : ''}`} aria-hidden />
      {config.label}
      {percent != null && percent > 0 && (
        <>
          <span className="w-14 h-1 rounded bg-blue-100 overflow-hidden" aria-hidden>
            <span className="block h-full bg-blue-600 rounded transition-all" style={{ width: `${percent}%` }} />
          </span>
          <span className="tabular-nums">{percent}%</span>
        </>
      )}
    </span>
  );
}
