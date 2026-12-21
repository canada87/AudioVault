import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  Loader2,
  Upload,
  FolderOpen,
  Info,
  Mic,
  User,
  Sparkles,
  SlidersHorizontal,
  Terminal,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { fetchSettings, patchSettings } from '../api/settings';
import { fetchStats } from '../api/stats';
import { importTranscriptions } from '../api/records';
import type { ImportResult } from '../api/records';
import { format, subDays, eachDayOfInterval } from 'date-fns';
import FolderBrowser from '../components/FolderBrowser';
import { Button, Card, Segmented } from '../components/ui';

type SectionId = 'overview' | 'you' | 'transcription' | 'summaries' | 'import' | 'other';

// `section` places the field in the sub-nav; a key without it shows under "Other".
type EditableKey =
  | { key: string; label: string; type: 'text' | 'number' | 'password'; help: string; section?: SectionId; options?: never }
  | { key: string; label: string; type: 'select'; help: string; section?: SectionId; options: { value: string; label: string }[] };

const EDITABLE_KEYS: EditableKey[] = [
  { key: 'OWNER_NAME', label: 'Your name', type: 'text', help: 'Given to the LLM as a participant of every recording', section: 'you' },
  { key: 'OWNER_ROLE', label: 'Your role', type: 'text', help: 'Optional, helps the LLM understand who is who', section: 'you' },
  { key: 'AUDIO_DIR', label: 'Audio Directory', type: 'text', help: 'Path to the folder containing audio/video files', section: 'transcription' },
  {
    key: 'STT_CHUNK_MINUTES',
    label: 'STT Chunk Size (minutes)',
    type: 'number',
    help: 'Audio is split into chunks of this length before transcription (default: 5)',
    section: 'transcription',
  },
  {
    key: 'STT_TIMEOUT_SECONDS',
    label: 'STT Timeout (seconds)',
    type: 'number',
    help: 'Max time to wait per chunk transcription response (default: 600)',
    section: 'transcription',
  },
  { key: 'LLM_DAILY_LIMIT', label: 'LLM Daily Limit', type: 'number', help: 'Max LLM calls per day', section: 'summaries' },
  {
    key: 'TRANSCRIPTION_CRON',
    label: 'Transcription Cron',
    type: 'text',
    help: 'Cron expression for auto-transcription (e.g. "0 4 * * *")',
    section: 'transcription',
  },
  {
    key: 'LLM_POLL_INTERVAL',
    label: 'LLM Poll Interval (minutes)',
    type: 'number',
    help: 'How often to check for transcribed records needing summaries',
    section: 'summaries',
  },
  {
    key: 'LLM_PROVIDER',
    label: 'LLM Provider',
    type: 'select',
    help: 'Which LLM provider to use for summarisation',
    section: 'summaries',
    options: [
      { value: 'gemini', label: 'Google Gemini' },
      { value: 'openai', label: 'OpenAI' },
    ],
  },
  {
    key: 'GEMINI_MODEL',
    label: 'Gemini Model',
    type: 'text',
    help: 'Model name used when provider is Gemini (e.g. gemini-2.5-flash)',
    section: 'summaries',
  },
  {
    key: 'OPENAI_MODEL',
    label: 'OpenAI Model',
    type: 'text',
    help: 'Model name used when provider is OpenAI (e.g. gpt-4o)',
    section: 'summaries',
  },
];

const SECTIONS: { id: SectionId; label: string; icon: React.ComponentType<{ className?: string }>; intro: string }[] = [
  { id: 'overview', label: 'Overview', icon: Info, intro: 'Recordings at a glance and LLM usage over the last 30 days.' },
  { id: 'you', label: 'You', icon: User, intro: 'Whoever records is in every meeting: no need to add yourself to contacts or participants.' },
  { id: 'transcription', label: 'Transcription', icon: Mic, intro: 'Where recordings are read from and how they are transcribed.' },
  { id: 'summaries', label: 'Summaries', icon: Sparkles, intro: 'How recordings are summarized once transcribed. Changes apply to the next summary, no restart.' },
  { id: 'import', label: 'Import', icon: Upload, intro: 'Bring in existing transcriptions as .txt files.' },
  { id: 'other', label: 'Other', icon: SlidersHorizontal, intro: 'Settings without a section yet.' },
];

const sectionOf = (k: EditableKey): SectionId => k.section ?? 'other';
const hasOther = EDITABLE_KEYS.some((k) => sectionOf(k) === 'other');

export default function SettingsPage(): React.ReactElement {
  const queryClient = useQueryClient();
  const [section, setSection] = useState<SectionId>('overview');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [promptValue, setPromptValue] = useState('');
  const [saved, setSaved] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const [importDir, setImportDir] = useState('');
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [folderBrowserOpen, setFolderBrowserOpen] = useState(false);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: fetchSettings,
  });

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['stats'],
    queryFn: fetchStats,
  });

  const resetForm = (): void => {
    if (!settings) return;
    const initial: Record<string, string> = {};
    for (const { key } of EDITABLE_KEYS) {
      initial[key] = settings[key] ?? '';
    }
    setFormValues(initial);
    setPromptValue(settings['LLM_PROMPT'] ?? '');
  };

  useEffect(() => {
    resetForm();
  }, [settings]);

  const importMutation = useMutation({
    mutationFn: (directory: string) => importTranscriptions(directory),
    onSuccess: (data) => {
      setImportResult(data);
      void queryClient.invalidateQueries({ queryKey: ['records'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload: Record<string, string> = { ...formValues };
      if (promptValue) {
        payload['LLM_PROMPT'] = promptValue;
      }
      return patchSettings(payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
      setSaved(true);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => setSaved(false), 2000);
    },
  });

  // Build last 30 days chart data
  const chartData = React.useMemo(() => {
    if (!stats) return [];
    const today = new Date();
    const days = eachDayOfInterval({ start: subDays(today, 29), end: today });
    const usageMap = new Map(stats.llm.usageLast30Days.map((d) => [d.date, d.count]));
    return days.map((day) => ({
      date: format(day, 'MM/dd'),
      count: usageMap.get(format(day, 'yyyy-MM-dd')) ?? 0,
    }));
  }, [stats]);

  if (settingsLoading) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }

  const changedLabels = settings
    ? [
        ...EDITABLE_KEYS.filter(({ key }) => (formValues[key] ?? '') !== (settings[key] ?? '')).map((k) => k.label),
        ...(promptValue !== (settings['LLM_PROMPT'] ?? '') ? ['prompt'] : []),
      ]
    : [];
  const dirty = changedLabels.length > 0;
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const setValue = (key: string, value: string): void => setFormValues((prev) => ({ ...prev, [key]: value }));

  const renderField = (k: EditableKey): React.ReactElement => {
    // Model keys are named after their provider (GEMINI_MODEL, OPENAI_MODEL).
    const inUse = k.key.endsWith('_MODEL') && k.key.startsWith((formValues['LLM_PROVIDER'] ?? '').toUpperCase() + '_');
    return (
      <div key={k.key} className="space-y-1.5">
        {k.type === 'select' ? (
          <>
            <div className="field-label">{k.label}</div>
            <div>
              <Segmented label={k.label} value={formValues[k.key] ?? ''} options={k.options} onChange={(v) => setValue(k.key, v)} />
            </div>
          </>
        ) : (
          <>
          <label htmlFor={k.key} className="field-label flex items-center gap-2">
            {k.label}
            {inUse && <span className="text-[11px] font-medium text-primary bg-primary-soft rounded-full px-2">in use</span>}
          </label>
          <input
            id={k.key}
            type={k.type}
            value={formValues[k.key] ?? ''}
            onChange={(e) => setValue(k.key, e.target.value)}
            className={`field-input ${k.key === 'AUDIO_DIR' || k.key === 'TRANSCRIPTION_CRON' ? 'font-mono text-[13px]' : ''}`}
          />
          </>
        )}
        <p className="text-xs text-muted-foreground">{k.help}</p>
      </div>
    );
  };

  const fieldsOf = (id: SectionId): EditableKey[] => EDITABLE_KEYS.filter((k) => sectionOf(k) === id);

  const kpis = stats
    ? [
        { label: 'recordings', value: stats.records.total, color: 'text-foreground' },
        { label: 'done', value: stats.records.done, color: 'text-success' },
        { label: 'pending', value: stats.records.pending, color: 'text-foreground' },
        { label: 'errors', value: stats.records.error, color: stats.records.error > 0 ? 'text-destructive' : 'text-foreground' },
      ]
    : [];

  const navItem = (active: boolean): string =>
    `w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[13.5px] text-left transition-colors cursor-pointer ${
      active ? 'bg-card text-foreground font-semibold shadow-[0_0_0_1px_hsl(var(--input))]' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
    }`;

  return (
    <div className="flex h-full min-h-0">
      <nav aria-label="Settings sections" className="w-[220px] shrink-0 border-r border-border px-3 py-5 space-y-0.5 hidden sm:block">
        {SECTIONS.filter((s) => s.id !== 'other' || hasOther).map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={section === s.id ? 'page' : undefined}
            onClick={() => setSection(s.id)}
            className={navItem(section === s.id)}
          >
            <s.icon className="w-4 h-4" aria-hidden />
            {s.label}
          </button>
        ))}
        <Link to="/logs" className={navItem(false)}>
          <Terminal className="w-4 h-4" aria-hidden />
          Logs
        </Link>
      </nav>

      <div className="flex-1 min-w-0 overflow-auto flex flex-col">
        <div className="flex-1 w-full max-w-[760px] px-9 pt-6 pb-10">
          {/* Narrow screens: the sub-nav becomes a segmented control */}
          <div className="sm:hidden mb-4 overflow-x-auto">
            <Segmented
              label="Settings section"
              value={section}
              options={SECTIONS.filter((s) => s.id !== 'other' || hasOther).map((s) => ({ value: s.id, label: s.label }))}
              onChange={setSection}
            />
          </div>

          <h1 className="font-serif text-[30px] font-medium leading-tight tracking-[-0.01em]">{current.label}</h1>
          <p className="text-[13.5px] text-muted-foreground mt-0.5 mb-5">{current.intro}</p>

          {section === 'overview' && (
            <div className="space-y-4">
              {statsLoading ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-label="Loading" />
                </div>
              ) : !stats ? (
                <p role="alert" className="text-sm text-destructive">Could not load statistics.</p>
              ) : (
                <>
                  <Card className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-border">
                    {kpis.map(({ label, value, color }) => (
                      <div key={label} className="px-4 py-3.5">
                        <div className={`font-serif text-[30px] leading-none ${color}`}>{value}</div>
                        <div className="text-xs text-muted-foreground mt-1.5">{label}</div>
                      </div>
                    ))}
                  </Card>
                  <Card className="p-4">
                    <div className="flex flex-wrap items-baseline gap-x-3 mb-3">
                      <h2 className="text-sm font-semibold text-foreground">LLM calls, last 30 days</h2>
                      <p className="text-xs text-muted-foreground">
                        Daily limit {stats.llm.dailyLimit} · {stats.llm.remaining} left today
                      </p>
                    </div>
                    <ResponsiveContainer width="100%" height={180}>
                      <BarChart data={chartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ece7e1" />
                        <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6f6760' }} tickLine={false} axisLine={false} interval={4} />
                        <YAxis tick={{ fontSize: 10, fill: '#6f6760' }} tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip
                          cursor={{ fill: '#f5f1ec' }}
                          formatter={(v: number) => [v, 'LLM calls']}
                          contentStyle={{
                            background: '#ffffff',
                            border: '1px solid #e3ddd5',
                            borderRadius: '8px',
                            fontSize: '12px',
                            color: '#292524',
                          }}
                        />
                        <Bar dataKey="count" radius={[3, 3, 0, 0]}>
                          {chartData.map((d) => (
                            <Cell
                              key={d.date}
                              fill="#9a3412"
                              fillOpacity={stats.llm.dailyLimit > 0 && d.count >= stats.llm.dailyLimit ? 1 : 0.4}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                    <p className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-primary/40" aria-hidden />
                        calls
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-primary" aria-hidden />
                        daily limit reached
                      </span>
                    </p>
                  </Card>
                </>
              )}
            </div>
          )}

          {(section === 'you' || section === 'transcription' || section === 'other') && (
            <div className="grid gap-5">{fieldsOf(section).map(renderField)}</div>
          )}

          {section === 'summaries' && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-5">{fieldsOf('summaries').map(renderField)}</div>
              <div className="space-y-1.5">
                <label htmlFor="prompt" className="field-label">
                  Prompt
                </label>
                <textarea
                  id="prompt"
                  value={promptValue}
                  onChange={(e) => setPromptValue(e.target.value)}
                  rows={10}
                  placeholder="Use {transcription} as placeholder for the transcription text..."
                  className="field-input font-mono text-[12.5px] leading-relaxed resize-y"
                />
                <p className="text-xs text-muted-foreground">
                  Use <code className="font-mono text-foreground">{'{transcription}'}</code> where the text of the meeting goes. Leave empty
                  to use the built-in default. The participants of the meeting are added automatically.
                </p>
              </div>
            </div>
          )}

          {section === 'import' && (
            <Card className="p-4 space-y-4">
              <p className="text-[13px] text-muted-foreground">
                Import .txt files named <code className="font-mono text-foreground">YYYY-MM-DD HH-MM-SS.txt</code> or{' '}
                <code className="font-mono text-foreground">YYYY-MM-DD HH-MM-SS - name.txt</code>. Records are created with status
                “transcribed” and audio marked as deleted.
              </p>
              <div className="space-y-1.5">
                <label htmlFor="import-dir" className="field-label">
                  Folder
                </label>
                <div className="flex gap-2">
                  <input
                    id="import-dir"
                    type="text"
                    value={importDir}
                    onChange={(e) => {
                      setImportDir(e.target.value);
                      setImportResult(null);
                    }}
                    placeholder="Path to folder containing .txt files..."
                    className="field-input flex-1 font-mono text-[13px]"
                  />
                  <Button icon={FolderOpen} onClick={() => setFolderBrowserOpen(true)}>
                    Browse
                  </Button>
                  <Button
                    variant="primary"
                    icon={Upload}
                    loading={importMutation.isPending}
                    onClick={() => importMutation.mutate(importDir)}
                    disabled={!importDir.trim()}
                  >
                    Import
                  </Button>
                </div>
              </div>
              {importMutation.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {importMutation.error instanceof Error ? importMutation.error.message : 'Import failed'}
                </p>
              )}
              {importResult && (
                <div className="text-sm space-y-1 p-3 bg-muted rounded-lg">
                  <p>
                    <span className="font-semibold text-success">{importResult.imported}</span> imported,{' '}
                    <span className="font-semibold text-muted-foreground">{importResult.skipped}</span> skipped (already exist)
                    {importResult.errors.length > 0 && (
                      <>
                        , <span className="font-semibold text-destructive">{importResult.errors.length}</span> errors
                      </>
                    )}
                  </p>
                  {importResult.errors.length > 0 && (
                    <ul className="text-xs text-destructive mt-1 space-y-0.5">
                      {importResult.errors.map((e, i) => (
                        <li key={i}>
                          {e.file}: {e.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>

        {(dirty || saved || saveMutation.isError) && (
          <div
            role="status"
            className="sticky bottom-0 flex flex-wrap items-center gap-2.5 bg-foreground text-background px-6 py-2.5 text-[13px]"
          >
            {saveMutation.isError ? (
              <>
                <AlertCircle className="w-4 h-4 text-red-300" aria-hidden />
                <span className="text-red-200">
                  Save failed: {saveMutation.error instanceof Error ? saveMutation.error.message : 'unknown error'}
                </span>
              </>
            ) : dirty ? (
              <>
                <Info className="w-4 h-4" aria-hidden />
                <span className="truncate">Unsaved changes: {changedLabels.join(', ')}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-lime-300" aria-hidden />
                <span>Settings saved</span>
              </>
            )}
            {dirty && (
              <span className="ml-auto flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    saveMutation.reset();
                    resetForm();
                  }}
                  disabled={saveMutation.isPending}
                  className="!bg-transparent !text-background !border-stone-600 hover:!bg-white/10"
                >
                  Discard
                </Button>
                <Button size="sm" variant="primary" loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                  Save
                </Button>
              </span>
            )}
          </div>
        )}
      </div>

      <FolderBrowser
        open={folderBrowserOpen}
        initialPath={importDir || undefined}
        onSelect={(selectedPath) => {
          setImportDir(selectedPath);
          setImportResult(null);
          setFolderBrowserOpen(false);
        }}
        onCancel={() => setFolderBrowserOpen(false)}
      />
    </div>
  );
}
