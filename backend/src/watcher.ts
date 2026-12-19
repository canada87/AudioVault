import * as fs from 'fs';
import * as path from 'path';
import * as child_process from 'child_process';
import chokidar from 'chokidar';
import { eq } from 'drizzle-orm';
import db, { sqlite } from './db';
import { records } from './db/schema';
import { renameAudioFile } from './services/file';
import type { FastifyBaseLogger } from 'fastify';

const FILENAME_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.(mp4|mkv)$/;
const SUPPORTED_EXTENSIONS = ['.mp4', '.mkv'];

function parseRecordedAt(filename: string): number {
  // filename: "YYYY-MM-DD HH-MM-SS.mp4" or ".mkv"
  const withoutExt = filename.replace(/\.(mp4|mkv)$/, '');
  // Convert "YYYY-MM-DD HH-MM-SS" → "YYYY-MM-DDTHH:MM:SS"
  const isoString = withoutExt.replace(' ', 'T').replace(/-(\d{2})-(\d{2})$/, ':$1:$2');
  const date = new Date(isoString);
  return Math.floor(date.getTime() / 1000);
}

function getDurationSeconds(filePath: string): number | null {
  try {
    const result = child_process.spawnSync('ffprobe', [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      filePath,
    ]);

    if (result.status !== 0) {
      return null;
    }

    interface FFProbeOutput {
      format?: {
        duration?: string;
      };
    }

    const output = JSON.parse(result.stdout.toString()) as FFProbeOutput;
    const duration = output.format?.duration;
    if (duration) {
      return Math.round(parseFloat(duration));
    }
    return null;
  } catch (_e) {
    return null;
  }
}

function normalizePath(filePath: string): string {
  return path.resolve(filePath).replace(/\\/g, '/');
}

// Sidecar written by AudioProbe next to the audio: `<base>.json` (contract in AudioProbe/SPEC.md).
// Every field but `version` is optional; anything malformed is ignored, never the recording.
interface Sidecar {
  title?: unknown;
  tags?: unknown;
  participants?: unknown;
}

function cleanString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function readSidecar(audioPath: string, logger: FastifyBaseLogger): Sidecar | null {
  const jsonPath = audioPath.replace(/\.(mp4|mkv)$/, '.json');
  if (!fs.existsSync(jsonPath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as unknown;
    if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('not an object');
    return data as Sidecar;
  } catch (err: unknown) {
    logger.warn({ err, jsonPath }, 'Invalid sidecar JSON, importing the audio only');
    return null;
  }
}

// Tags matched by name (case-insensitive), contacts by email then name; missing ones are created.
// One synchronous transaction: no interleaving with other writers.
function linkSidecarTagsAndParticipants(recordId: number, sidecar: Sidecar): void {
  // Lower-cased like every tag created through /api/tags.
  const tagNames = Array.isArray(sidecar.tags)
    ? sidecar.tags.map((t) => cleanString(t)?.toLowerCase()).filter((t): t is string => !!t)
    : [];
  const people = Array.isArray(sidecar.participants)
    ? sidecar.participants
        .filter((p): p is { name?: unknown; email?: unknown } => typeof p === 'object' && p !== null)
        .map((p) => ({ name: cleanString(p.name), email: cleanString(p.email) }))
        .filter((p) => p.name || p.email)
    : [];

  sqlite.transaction(() => {
    // Lower-cased in JS: SQLite's lower() only folds ASCII.
    const tagByName = new Map(
      (sqlite.prepare('SELECT id, name FROM tags').all() as Array<{ id: number; name: string }>).map((t) => [
        t.name.toLowerCase(),
        t.id,
      ]),
    );
    const insertTag = sqlite.prepare('INSERT INTO tags (name) VALUES (?)');
    const linkTag = sqlite.prepare('INSERT OR IGNORE INTO record_tags (record_id, tag_id) VALUES (?, ?)');
    for (const name of tagNames) {
      let id = tagByName.get(name);
      if (id === undefined) {
        id = Number(insertTag.run(name).lastInsertRowid);
        tagByName.set(name, id);
      }
      linkTag.run(recordId, id);
    }

    const contacts = sqlite.prepare('SELECT id, name, email FROM contacts ORDER BY id').all() as Array<{
      id: number;
      name: string;
      email: string | null;
    }>;
    const insertContact = sqlite.prepare('INSERT INTO contacts (name, email) VALUES (?, ?)');
    const linkContact = sqlite.prepare('INSERT OR IGNORE INTO record_contacts (record_id, contact_id) VALUES (?, ?)');
    for (const p of people) {
      const email = p.email?.toLowerCase();
      const name = p.name?.toLowerCase();
      let found =
        (email && contacts.find((c) => c.email?.toLowerCase() === email)) ||
        (name && contacts.find((c) => c.name.toLowerCase() === name));
      if (!found) {
        found = { id: Number(insertContact.run(p.name ?? p.email, p.email).lastInsertRowid), name: p.name ?? p.email!, email: p.email };
        contacts.push(found);
      }
      linkContact.run(recordId, found.id);
    }
  })();
}

async function applySidecar(recordId: number, audioPath: string, logger: FastifyBaseLogger): Promise<void> {
  const sidecar = readSidecar(audioPath, logger);
  if (!sidecar) return;

  try {
    linkSidecarTagsAndParticipants(recordId, sidecar);
  } catch (err: unknown) {
    logger.error({ err, recordId }, 'Could not apply sidecar tags/participants');
  }

  const title = cleanString(sidecar.title);
  if (title) {
    try {
      await renameAudioFile(recordId, title);
    } catch (err: unknown) {
      logger.error({ err, recordId, title }, 'Could not apply sidecar title');
    }
  }
  logger.info({ recordId, title }, 'Sidecar JSON applied');
}

async function processFile(filePath: string, logger: FastifyBaseLogger): Promise<void> {
  filePath = normalizePath(filePath);
  const filename = path.basename(filePath);

  if (!FILENAME_PATTERN.test(filename)) {
    logger.warn({ filename }, 'File does not match expected pattern, skipping');
    return;
  }

  // Check if already in DB
  const existing = await db
    .select({ id: records.id })
    .from(records)
    .where(eq(records.file_path, filePath));

  if (existing.length > 0) {
    return;
  }

  const recorded_at = parseRecordedAt(filename);
  const duration_seconds = getDurationSeconds(filePath);

  const [created] = await db.insert(records).values({
    original_name: filename,
    display_name: null,
    recorded_at,
    file_path: filePath,
    audio_deleted: 0,
    status: 'pending',
    duration_seconds,
    created_at: Math.floor(Date.now() / 1000),
    updated_at: Math.floor(Date.now() / 1000),
  }).returning({ id: records.id });

  logger.info({ filename, recorded_at, duration_seconds }, 'New record added to database');
  await applySidecar(created.id, filePath, logger);
}

export async function scanDirectory(logger: FastifyBaseLogger): Promise<{ added: number; scanned: number }> {
  const audioDir = process.env['AUDIO_DIR'];
  if (!audioDir) {
    throw new Error('AUDIO_DIR not configured');
  }
  if (!fs.existsSync(audioDir)) {
    throw new Error('AUDIO_DIR does not exist');
  }

  const files = fs.readdirSync(audioDir).filter((f) =>
    SUPPORTED_EXTENSIONS.some((ext) => f.endsWith(ext)),
  );

  let added = 0;
  for (const file of files) {
    const filePath = path.join(audioDir, file);
    const normalized = normalizePath(filePath);
    // Check if already in DB before full processing
    const existing = await db
      .select({ id: records.id })
      .from(records)
      .where(eq(records.file_path, normalized));

    if (existing.length > 0) continue;

    try {
      await processFile(filePath, logger);
      added++;
    } catch (err: unknown) {
      logger.error({ err, file }, 'Error processing file during manual scan');
    }
  }

  logger.info({ added, scanned: files.length }, 'Manual scan completed');
  return { added, scanned: files.length };
}

export function startWatcher(logger: FastifyBaseLogger): void {
  const audioDir = process.env['AUDIO_DIR'];
  if (!audioDir) {
    logger.warn('AUDIO_DIR not configured, file watcher disabled');
    return;
  }

  if (!fs.existsSync(audioDir)) {
    logger.warn({ audioDir }, 'AUDIO_DIR does not exist, file watcher disabled');
    return;
  }

  // Initial scan — process sequentially to avoid SQLite contention
  const files = fs.readdirSync(audioDir);
  (async () => {
    for (const file of files) {
      if (SUPPORTED_EXTENSIONS.some((ext) => file.endsWith(ext))) {
        const filePath = path.join(audioDir, file);
        try {
          await processFile(filePath, logger);
        } catch (err: unknown) {
          logger.error({ err, file }, 'Error processing file during initial scan');
        }
      }
    }
    logger.info({ count: files.filter((f) => SUPPORTED_EXTENSIONS.some((ext) => f.endsWith(ext))).length }, 'Initial scan completed');
  })().catch((err: unknown) => {
    logger.error({ err }, 'Initial scan failed');
  });

  // Watch for new files
  const watcher = chokidar.watch(audioDir, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 2000,
      pollInterval: 100,
    },
  });

  watcher.on('add', (filePath: string) => {
    if (SUPPORTED_EXTENSIONS.some((ext) => filePath.endsWith(ext))) {
      processFile(filePath, logger).catch((err: unknown) => {
        logger.error({ err, filePath }, 'Error processing new file');
      });
    }
  });

  watcher.on('error', (error: unknown) => {
    logger.error({ error }, 'Watcher error');
  });

  logger.info({ audioDir }, 'File watcher started');
}
