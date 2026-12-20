import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2, Check, ChevronDown, Terminal } from 'lucide-react';
import { fetchLogs, clearLogs, type LogEntry } from '../api/logs';
import { Button, PageHeader, Segmented } from '../components/ui';

const LEVELS = ['all', 'info', 'warn', 'error', 'fatal'] as const;
type LevelFilter = (typeof LEVELS)[number];

const LEVEL_COLORS: Record<string, string> = {
  trace: 'text-stone-500',
  debug: 'text-stone-400',
  info: 'text-sky-300',
  warn: 'text-amber-300',
  error: 'text-red-300',
  fatal: 'text-red-300 font-bold',
};

const LEVEL_BG: Record<string, string> = {
  warn: 'bg-amber-950/60',
  error: 'bg-red-950/60',
  fatal: 'bg-red-950',
};

const KNOWN_KEYS = ['id', 'level', 'levelLabel', 'msg', 'time', 'pid', 'hostname', 'reqId', 'req', 'res', 'responseTime'];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
}

function LogRow({ entry, expanded, onToggle }: { entry: LogEntry; expanded: boolean; onToggle: () => void }): React.ReactElement {
  const levelColor = LEVEL_COLORS[entry.levelLabel] ?? 'text-stone-300';
  const bg = LEVEL_BG[entry.levelLabel] ?? '';
  const extraKeys = Object.keys(entry).filter((k) => !KNOWN_KEYS.includes(k));
  const hasExtra = extraKeys.length > 0;

  const line = (
    <>
      <span className="text-stone-500 tabular-nums whitespace-nowrap">
        {formatDate(entry.time)} {formatTime(entry.time)}
      </span>
      <span className={`font-semibold uppercase ${levelColor}`}>{entry.levelLabel}</span>
      <span className="break-all whitespace-pre-wrap text-stone-200">{entry.msg || '(no message)'}</span>
      <span className="w-3">
        {hasExtra && (
          <ChevronDown className={`w-3 h-3 mt-0.5 text-stone-500 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden />
        )}
      </span>
    </>
  );
  const grid = 'grid grid-cols-[124px_48px_1fr_12px] gap-3 px-4 py-1.5 text-left w-full';

  return (
    <div className={`border-b border-stone-800 ${bg}`}>
      {hasExtra ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggle}
          className={`${grid} cursor-pointer hover:bg-white/5 transition-colors focus-visible:ring-inset focus-visible:ring-offset-0`}
        >
          {line}
        </button>
      ) : (
        <div className={grid}>{line}</div>
      )}
      {expanded && hasExtra && (
        <pre className="ml-[212px] mr-4 mb-2 p-2 rounded-md bg-black/30 text-stone-400 overflow-x-auto max-h-48">
          {JSON.stringify(Object.fromEntries(extraKeys.map((k) => [k, entry[k]])), null, 2)}
        </pre>
      )}
    </div>
  );
}

function Toggle({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title: string }): React.ReactElement {
  return (
    <Button
      size="sm"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      icon={on ? Check : undefined}
      className={on ? '' : 'text-muted-foreground'}
    >
      {children}
    </Button>
  );
}

export default function LogsPage(): React.ReactElement {
  const queryClient = useQueryClient();
  const [level, setLevel] = useState<LevelFilter>('all');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['logs', level],
    queryFn: () =>
      fetchLogs({
        level: level === 'all' ? undefined : level,
        limit: 1000,
      }),
    refetchInterval: autoRefresh ? 3000 : false,
  });

  const clearMutation = useMutation({
    mutationFn: clearLogs,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['logs'] });
    },
  });

  // Auto-scroll to bottom when new entries arrive
  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [data, autoScroll]);

  const entries = data?.entries ?? [];
  // Reverse so oldest is at top (entries come newest-first from API)
  const sorted = [...entries].reverse();

  const toggleExpand = (id: number): void => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const errorCount = entries.filter((e) => e.level >= 50).length;
  const warnCount = entries.filter((e) => e.level >= 40 && e.level < 50).length;

  const levelOptions: { value: LevelFilter; label: React.ReactNode }[] = [
    { value: 'all', label: 'All' },
    { value: 'info', label: 'Info' },
    { value: 'warn', label: warnCount > 0 ? <>Warn · <span className="text-amber-700">{warnCount}</span></> : 'Warn' },
    { value: 'error', label: errorCount > 0 ? <>Error · <span className="text-destructive">{errorCount}</span></> : 'Error' },
    { value: 'fatal', label: 'Fatal' },
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <PageHeader
        title="Logs"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            {autoRefresh ? (
              <>
                <span className="relative flex w-2 h-2" aria-hidden>
                  <span className="absolute inset-0 rounded-full bg-success opacity-60 animate-ping" />
                  <span className="relative w-2 h-2 rounded-full bg-success" />
                </span>
                <span className="text-success font-medium">Live</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-faint" aria-hidden />
                <span>Paused</span>
              </>
            )}
            <span>· {data?.total ?? 0} in buffer · {sorted.length} shown</span>
          </span>
        }
        actions={
          <>
            <Segmented label="Log level" value={level} options={levelOptions} onChange={setLevel} />
            <Toggle on={autoRefresh} onClick={() => setAutoRefresh((v) => !v)} title={autoRefresh ? 'Pause auto-refresh' : 'Resume auto-refresh (every 3s)'}>
              Auto-refresh
            </Toggle>
            <Toggle on={autoScroll} onClick={() => setAutoScroll((v) => !v)} title="Keep the newest line in view">
              Follow
            </Toggle>
            <Button
              size="sm"
              variant="danger-ghost"
              icon={Trash2}
              loading={clearMutation.isPending}
              onClick={() => clearMutation.mutate()}
              title="Clear all logs"
            >
              Clear
            </Button>
          </>
        }
      />

      {clearMutation.isError && (
        <p role="alert" className="mx-8 mb-2 text-sm text-destructive">
          Could not clear logs: {clearMutation.error instanceof Error ? clearMutation.error.message : 'unknown error'}
        </p>
      )}

      <div className="flex-1 min-h-0 mx-8 mb-6 flex flex-col rounded-xl overflow-hidden bg-stone-900 text-stone-200 font-mono text-xs">
        <div className="flex items-center gap-2.5 px-4 py-2.5 border-b border-stone-800 font-sans text-[12.5px] text-stone-400 shrink-0">
          <Terminal className="w-4 h-4" aria-hidden />
          <span>Newest at the bottom · click a line for details</span>
          <span className="ml-auto">Max 2000 entries / 24h retention</span>
        </div>
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto">
          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-stone-500" aria-label="Loading" />
            </div>
          ) : isError ? (
            <p role="alert" className="p-4 font-sans text-sm text-red-300">
              Could not load logs: {error instanceof Error ? error.message : 'unknown error'}
            </p>
          ) : sorted.length === 0 ? (
            <div className="flex items-center justify-center h-40 font-sans text-sm text-stone-400">No log entries</div>
          ) : (
            sorted.map((entry) => (
              <LogRow
                key={entry.id}
                entry={entry}
                expanded={expandedIds.has(entry.id)}
                onToggle={() => toggleExpand(entry.id)}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
