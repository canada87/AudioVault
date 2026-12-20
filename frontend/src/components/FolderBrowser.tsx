import React, { useState, useEffect, useCallback, useId } from 'react';
import { Folder, FileText, ArrowUp, Loader2, X, FolderOpen } from 'lucide-react';
import { browseDirectory } from '../api/records';
import type { DirectoryEntry } from '../api/records';
import { Button, IconButton } from './ui';

interface FolderBrowserProps {
  open: boolean;
  initialPath?: string;
  onSelect: (path: string) => void;
  onCancel: () => void;
}

export default function FolderBrowser({
  open,
  initialPath,
  onSelect,
  onCancel,
}: FolderBrowserProps): React.ReactElement | null {
  const [currentPath, setCurrentPath] = useState('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [txtCount, setTxtCount] = useState(0);
  const titleId = useId();

  const navigate = useCallback(async (dir?: string) => {
    setLoading(true);
    setError('');
    try {
      const result = await browseDirectory(dir);
      setCurrentPath(result.current);
      setParentPath(result.parent);
      setEntries(result.entries);
      setTxtCount(result.entries.filter((e) => e.type === 'file').length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to browse directory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void navigate(initialPath || undefined);
    }
  }, [open, initialPath, navigate]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-stone-900/50" onClick={onCancel} aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative bg-card border border-border rounded-xl shadow-[0_24px_60px_-20px_rgba(41,37,36,0.45)] w-full max-w-lg flex flex-col max-h-[80vh]"
      >
        <div className="flex items-center gap-3 px-5 pt-4 pb-3">
          <FolderOpen className="w-5 h-5 text-primary" aria-hidden />
          <h3 id={titleId} className="flex-1 text-base font-semibold text-foreground">
            Select folder
          </h3>
          <IconButton label="Close" icon={X} onClick={onCancel} />
        </div>

        <div className="flex items-center gap-2 mx-5 mb-3 pl-3 pr-1 py-1 rounded-lg bg-muted border border-border">
          <p className="flex-1 min-w-0 text-xs font-mono text-foreground truncate" title={currentPath}>
            {currentPath || 'Root'}
          </p>
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowUp}
            disabled={parentPath === null || loading}
            onClick={() => parentPath !== null && void navigate(parentPath)}
          >
            Up
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto min-h-[200px] max-h-[400px] border-y border-border">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-label="Loading" />
            </div>
          ) : error ? (
            <p role="alert" className="p-4 text-sm text-destructive">{error}</p>
          ) : entries.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground italic">Empty folder</p>
          ) : (
            <ul className="py-1">
              {entries.map((entry) => (
                <li key={entry.path}>
                  {entry.type === 'directory' ? (
                    <button
                      type="button"
                      onClick={() => void navigate(entry.path)}
                      className="w-full flex items-center gap-3 px-5 py-2 text-sm text-left text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      <Folder className="w-4 h-4 text-primary shrink-0" aria-hidden />
                      <span className="truncate">{entry.name}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-3 px-5 py-2 text-sm text-muted-foreground">
                      <FileText className="w-4 h-4 text-faint shrink-0" aria-hidden />
                      <span className="truncate">{entry.name}</span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3">
          <p className="text-xs text-muted-foreground">
            {txtCount > 0 ? (
              <span className="text-success font-medium">
                {txtCount} .txt file{txtCount !== 1 ? 's' : ''} found
              </span>
            ) : (
              'No .txt files in this folder'
            )}
          </p>
          <div className="flex gap-2">
            <Button onClick={onCancel}>Cancel</Button>
            <Button variant="primary" onClick={() => onSelect(currentPath)} disabled={!currentPath}>
              Select this folder
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
