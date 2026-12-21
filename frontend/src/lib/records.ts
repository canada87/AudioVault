import type { AudioRecord } from '../api/records';

const extOf = (name: string): string => {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i) : '';
};

/**
 * A renamed file is "<date part> <title><ext>" (see backend renameAudioFile), so the title is
 * what follows the original base name. Unrenamed recordings have no title.
 */
export function recordTitle(record: Pick<AudioRecord, 'original_name' | 'display_name'>): {
  base: string;
  title: string | null;
} {
  const ext = extOf(record.original_name);
  const base = record.original_name.slice(0, record.original_name.length - ext.length);
  const shown = record.display_name ?? record.original_name;
  const noExt = shown.endsWith(ext) ? shown.slice(0, shown.length - ext.length) : shown;
  if (noExt === base) return { base, title: null };
  return { base, title: noExt.startsWith(`${base} `) ? noExt.slice(base.length + 1) : noExt };
}

/** Plain-text start of a Markdown summary, for list previews. */
export function excerpt(markdown: string, max = 220): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+.*$/gm, ' ') // headings are labels like "Key points", skip them
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** Confirmation text before deleting audio files: without a transcript the content is lost for good. */
export function deleteAudioWarning(records: Pick<AudioRecord, 'transcription'>[]): string {
  const untranscribed = records.filter((r) => !r.transcription).length;
  const lost =
    untranscribed === 0
      ? ''
      : records.length === 1
        ? ' This recording has no transcript yet: without the audio it can never be transcribed.'
        : ` ${untranscribed} of them have no transcript yet: without the audio they can never be transcribed.`;
  return `The audio will be permanently deleted. Transcripts and summaries are kept.${lost}`;
}

/** One-line preview under a recording in the list. */
export function previewLine(record: AudioRecord): string {
  if (record.summary) return excerpt(record.summary);
  switch (record.status) {
    case 'pending':
      return 'Waiting for the next transcription run.';
    case 'transcribing':
      return record.transcription_progress && record.transcription_progress.totalChunks > 1
        ? `Transcribing · chunk ${record.transcription_progress.currentChunk} of ${record.transcription_progress.totalChunks}`
        : 'Transcribing…';
    case 'transcribed':
      return 'Transcribed — waiting for the summary.';
    case 'processing':
      return 'Writing the summary…';
    case 'error':
      return 'Something went wrong. Open it to try again.';
    default:
      return record.transcription ? excerpt(record.transcription) : '';
  }
}
