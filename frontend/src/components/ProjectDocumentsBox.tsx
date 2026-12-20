import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { FileText, Loader2, Trash2, UploadCloud, X } from 'lucide-react';
import {
  DOCUMENT_EXTENSIONS,
  MAX_DOCUMENT_BYTES,
  deleteProjectDocument,
  documentDownloadUrl,
  documentViewUrl,
  fetchProjectDocuments,
  isPdf,
  uploadProjectDocument,
} from '../api/documents';
import type { ProjectDocument } from '../api/documents';
import ConfirmDialog from './ConfirmDialog';
import { Card, IconButton } from './ui';

interface UploadItem {
  key: string;
  name: string;
  status: 'uploading' | 'error';
  error?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validate(file: File): string | null {
  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  if (!(DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) {
    return `Unsupported type. Allowed: ${DOCUMENT_EXTENSIONS.join(', ')}`;
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return `Too large (max ${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB)`;
  }
  return null;
}

// Documents stored with one project. Kept on the server's disk, never used to generate reports.
export default function ProjectDocumentsBox({ projectId }: { projectId: number }): React.ReactElement {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  // dragenter/dragleave also fire for child elements: count them instead of toggling a boolean.
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<ProjectDocument | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ['project-documents', projectId],
    queryFn: () => fetchProjectDocuments(projectId),
  });

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['project-documents', projectId] });
  };

  const uploadFiles = (files: File[]): void => {
    files.forEach((file, index) => {
      const key = `${Date.now()}-${index}-${file.name}`;
      const problem = validate(file);
      if (problem) {
        setUploads((prev) => [...prev, { key, name: file.name, status: 'error', error: problem }]);
        return;
      }

      setUploads((prev) => [...prev, { key, name: file.name, status: 'uploading' }]);
      uploadProjectDocument(projectId, file).then(
        () => {
          setUploads((prev) => prev.filter((u) => u.key !== key));
          refresh();
        },
        (e: Error) => {
          setUploads((prev) => prev.map((u) => (u.key === key ? { ...u, status: 'error', error: e.message } : u)));
        },
      );
    });
  };

  const handleDrop = (e: React.DragEvent): void => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    uploadFiles([...e.dataTransfer.files]);
  };

  const handleDelete = (doc: ProjectDocument): void => {
    setConfirmDelete(null);
    deleteProjectDocument(projectId, doc.id).then(
      () => { setDeleteError(null); refresh(); },
      (e: Error) => setDeleteError(e.message),
    );
  };

  const openPicker = (): void => inputRef.current?.click();

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted-foreground">
        Files kept with this project — stored locally, never used to generate reports.
      </p>

      <div
        role="button"
        tabIndex={0}
        aria-label="Upload documents"
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openPicker();
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          dragDepth.current -= 1;
          if (dragDepth.current <= 0) {
            dragDepth.current = 0;
            setDragging(false);
          }
        }}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-7 text-center cursor-pointer transition-colors ${
          dragging ? 'border-primary bg-primary-soft' : 'border-input bg-background hover:border-primary/60 hover:bg-primary-soft/50'
        }`}
      >
        <UploadCloud className={`w-7 h-7 ${dragging ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden />
        <span className="text-sm font-medium text-foreground">
          {dragging ? 'Drop to upload' : 'Drag documents here, or click to browse'}
        </span>
        <span className="text-xs text-muted-foreground">
          {DOCUMENT_EXTENSIONS.join(' ')} · up to {Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB each
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={DOCUMENT_EXTENSIONS.join(',')}
          className="hidden"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            uploadFiles([...(e.target.files ?? [])]);
            e.target.value = ''; // let the same file be picked again
          }}
        />
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-1.5">
          {uploads.map((u) => (
            <li
              key={u.key}
              className={`flex items-center gap-2 text-[13px] rounded-lg px-3 py-2 ${
                u.status === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground'
              }`}
            >
              {u.status === 'uploading' && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />}
              <span className="flex-1 min-w-0">
                <span className="font-medium break-all">{u.name}</span>
                {u.status === 'uploading' ? ' — uploading…' : ` — ${u.error}`}
              </span>
              {u.status === 'error' && (
                <IconButton
                  label="Dismiss"
                  icon={X}
                  onClick={() => setUploads((prev) => prev.filter((x) => x.key !== u.key))}
                  className="!w-7 !h-7 !text-destructive"
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {deleteError && <p className="text-[13px] text-destructive">{deleteError}</p>}

      {isLoading ? (
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-label="Loading documents" />
      ) : documents.length === 0 ? (
        uploads.length === 0 && (
          <p className="text-[13px] text-muted-foreground">No documents yet — drop a brief, a contract or slides above.</p>
        )
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {documents.map((doc) => (
            <div key={doc.id} className="group flex items-center gap-3 px-4 py-3 hover:bg-background transition-colors">
              <span className="grid place-items-center w-9 h-9 rounded-lg bg-muted shrink-0">
                <FileText className="w-4 h-4 text-muted-foreground" aria-hidden />
              </span>
              <a
                href={isPdf(doc) ? documentViewUrl(projectId, doc.id) : documentDownloadUrl(projectId, doc.id)}
                {...(isPdf(doc) ? { target: '_blank', rel: 'noopener noreferrer' } : { download: doc.name })}
                title={isPdf(doc) ? 'Click to open in a new tab' : 'Click to download'}
                className="flex-1 min-w-0 cursor-pointer rounded"
              >
                <div className="text-sm font-medium text-foreground truncate group-hover:underline">{doc.name}</div>
                <div className="text-xs text-muted-foreground">
                  {formatBytes(doc.size_bytes)} · {format(new Date(doc.created_at * 1000), 'MMM d, yyyy HH:mm')}
                </div>
              </a>
              <IconButton label={`Delete ${doc.name}`} icon={Trash2} tone="danger" onClick={() => setConfirmDelete(doc)} />
            </div>
          ))}
        </Card>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        title={`Delete "${confirmDelete?.name ?? ''}"?`}
        description="The file will be permanently removed from this project. This action cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => confirmDelete && handleDelete(confirmDelete)}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
