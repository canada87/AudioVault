import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Link, useMatch, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ScanLine, Settings, Sparkles, SquareTerminal, X, AlertTriangle } from 'lucide-react';
import RecordingsPage from './pages/RecordingsPage';
import CalendarView from './pages/CalendarView';
import SettingsPage from './pages/SettingsPage';
import LogsPage from './pages/LogsPage';
import TagsPage from './pages/TagsPage';
import ProjectsPage from './pages/ProjectsPage';
import ProjectDetail from './pages/ProjectDetail';
import ContactsPage from './pages/ContactsPage';
import { PlayerProvider } from './components/Player';
import { Button } from './components/ui';
import { scanAudioDirectory } from './api/records';
import { fetchLimitsToday } from './api/stats';

const navItems = [
  { to: '/calendar', label: 'Calendar' },
  { to: '/projects', label: 'Projects' },
  { to: '/tags', label: 'Tags' },
  { to: '/contacts', label: 'Contacts' },
];

const navClass = (active: boolean): string =>
  `px-3 py-1.5 rounded-lg text-[13.5px] font-medium transition-colors ${
    active ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground'
  }`;

type ScanToast = { kind: 'ok'; added: number; scanned: number } | { kind: 'error'; message: string };

function TopBar(): React.ReactElement {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const homeMatch = useMatch('/');
  const recordMatch = useMatch('/recordings/:id');
  const onRecordings = homeMatch !== null || recordMatch !== null;
  const [scanning, setScanning] = useState(false);
  const [toast, setToast] = useState<ScanToast | null>(null);

  const { data: limits } = useQuery({ queryKey: ['limits'], queryFn: fetchLimitsToday, refetchInterval: 30_000 });

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const scan = async (): Promise<void> => {
    setScanning(true);
    setToast(null);
    try {
      const result = await scanAudioDirectory();
      setToast({ kind: 'ok', ...result });
      if (result.added > 0) {
        void queryClient.invalidateQueries({ queryKey: ['records'] });
        void queryClient.invalidateQueries({ queryKey: ['stats'] });
      }
    } catch (e) {
      setToast({ kind: 'error', message: e instanceof Error ? e.message : 'Scan failed' });
    } finally {
      setScanning(false);
    }
  };

  return (
    <header className="relative h-14 shrink-0 flex items-center gap-5 px-5 border-b border-border bg-background">
      <Link to="/" className="flex items-center gap-2 font-serif text-xl font-semibold text-foreground">
        <img src="/favicon.svg" alt="" className="h-7 w-7" />
        <span className="hidden sm:inline">AudioVault</span>
      </Link>
      <nav className="flex gap-0.5" aria-label="Main">
        <Link to="/" className={navClass(onRecordings)} aria-current={onRecordings ? 'page' : undefined}>
          Recordings
        </Link>
        {navItems.map(({ to, label }) => (
          <NavLink key={to} to={to} className={({ isActive }) => navClass(isActive)}>
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-2.5">
        {limits && (
          <span
            className="hidden md:inline-flex items-center gap-2 text-xs text-muted-foreground px-2.5 py-1 rounded-full bg-muted"
            title="LLM summaries left today"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden />
            {limits.limit <= 10 && (
              <span className="flex gap-[3px]" aria-hidden>
                {Array.from({ length: limits.limit }, (_, i) => (
                  <span key={i} className={`w-[7px] h-[7px] rounded-full ${i < limits.remaining ? 'bg-primary' : 'bg-input'}`} />
                ))}
              </span>
            )}
            {limits.remaining} of {limits.limit} left
          </span>
        )}
        <Button variant="dark" icon={ScanLine} loading={scanning} onClick={() => void scan()} title="Look for new files in the audio folder">
          {scanning ? 'Scanning…' : 'Scan for new'}
        </Button>
        {[
          { to: '/logs', label: 'Logs', icon: SquareTerminal },
          { to: '/settings', label: 'Settings', icon: Settings },
        ].map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            aria-label={label}
            title={label}
            className={({ isActive }) =>
              `inline-grid place-items-center w-8 h-8 rounded-lg transition-colors ${
                isActive ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`
            }
          >
            <Icon className="w-4 h-4" aria-hidden />
          </NavLink>
        ))}
      </div>

      <div aria-live="polite" className="absolute right-5 top-[64px] z-40">
        {toast && (
          <div className="flex items-center gap-2.5 rounded-xl bg-foreground text-background px-3.5 py-2.5 text-[13px] shadow-xl">
            {toast.kind === 'ok' ? (
              <>
                <Check className="w-4 h-4" aria-hidden />
                {toast.added > 0
                  ? `${toast.added} new recording${toast.added > 1 ? 's' : ''} found · ${toast.scanned} files scanned`
                  : `No new recordings · ${toast.scanned} files scanned`}
                {toast.added > 0 && (
                  <button type="button" onClick={() => navigate('/')} className="font-semibold text-orange-300 hover:underline cursor-pointer">
                    Show
                  </button>
                )}
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-red-300" aria-hidden />
                Scan failed: {toast.message}
              </>
            )}
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="opacity-70 hover:opacity-100 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

export default function App(): React.ReactElement {
  return (
    <BrowserRouter>
      <div className="flex flex-col h-dvh bg-background">
        <PlayerProvider>
          <TopBar />
          <main className="flex-1 min-h-0 overflow-auto">
            <Routes>
              {/* The reader lives inside the recordings page, so list state survives opening a recording */}
              <Route path="/" element={<RecordingsPage />}>
                <Route path="recordings/:id" element={null} />
              </Route>
              <Route path="/calendar" element={<CalendarView />} />
              <Route path="/tags" element={<TagsPage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:id" element={<ProjectDetail />} />
              <Route path="/contacts" element={<ContactsPage />} />
              <Route path="/logs" element={<LogsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </main>
        </PlayerProvider>
      </div>
    </BrowserRouter>
  );
}
