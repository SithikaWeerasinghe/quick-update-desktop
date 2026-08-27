import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { SessionPayload, SessionState } from './types/session';

const SESSION_FILE = 'current-session.json';
const IMAGES_DIR = 'session-images';
const FORMAT_VERSION = 1;

const MAX_UPDATES = 500;
const MAX_NOTE_LENGTH = 20_000;
const MAX_SUMMARY_LENGTH = 200_000;
const MAX_SCREENSHOT_LENGTH = 25_000_000;

const DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/;

const EXTENSIONS: Record<string, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
};

interface StoredUpdate {
  id: string;
  note: string;
  screenshotFile: string | null;
}

/** Maps an update id to the image file already written for it. */
let imageIndex = new Map<string, string>();

/** Serialises every disk operation so a save can never interleave with a clear. */
let queue: Promise<unknown> = Promise.resolve();

const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
};

const sessionFilePath = () => path.join(app.getPath('userData'), SESSION_FILE);
const tempFilePath = () => `${sessionFilePath()}.tmp`;
const imagesDirPath = () => path.join(app.getPath('userData'), IMAGES_DIR);

const emptySession = (): SessionState => ({ updates: [], summary: '' });

const decodeDataUrl = (value: string): { buffer: Buffer; extension: string } | null => {
  const match = DATA_URL_PATTERN.exec(value);
  if (!match) return null;

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) return null;

  return { buffer, extension: EXTENSIONS[match[1]] ?? 'png' };
};

/** Guards against a malformed or hostile payload before anything touches disk. */
export const isValidSessionPayload = (value: unknown): value is SessionPayload => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Record<string, unknown>;
  if (typeof candidate.summary !== 'string') return false;
  if (candidate.summary.length > MAX_SUMMARY_LENGTH) return false;
  if (!Array.isArray(candidate.updates)) return false;
  if (candidate.updates.length > MAX_UPDATES) return false;

  return candidate.updates.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false;

    const update = entry as Record<string, unknown>;
    if (typeof update.id !== 'string' || update.id.length === 0 || update.id.length > 100) {
      return false;
    }
    if (typeof update.note !== 'string' || update.note.length > MAX_NOTE_LENGTH) return false;
    if (typeof update.screenshotStored !== 'boolean') return false;
    if (update.screenshot === null) return true;

    return (
      typeof update.screenshot === 'string' &&
      update.screenshot.length <= MAX_SCREENSHOT_LENGTH
    );
  });
};

const parseStoredSession = (raw: string): { updates: StoredUpdate[]; summary: string } | null => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) return null;

  const candidate = parsed as Record<string, unknown>;
  if (typeof candidate.summary !== 'string' || !Array.isArray(candidate.updates)) return null;

  const updates: StoredUpdate[] = [];

  for (const entry of candidate.updates) {
    if (typeof entry !== 'object' || entry === null) continue;

    const update = entry as Record<string, unknown>;
    if (typeof update.id !== 'string' || typeof update.note !== 'string') continue;

    const file = typeof update.screenshotFile === 'string' ? update.screenshotFile : null;
    // Never trust a stored name to stay inside the images directory.
    const safeFile = file && path.basename(file) === file ? file : null;

    updates.push({ id: update.id, note: update.note, screenshotFile: safeFile });
  }

  return { updates, summary: candidate.summary };
};

const removeSessionFiles = async () => {
  imageIndex = new Map();
  await fs.rm(tempFilePath(), { force: true });
  await fs.rm(sessionFilePath(), { force: true });
  await fs.rm(imagesDirPath(), { recursive: true, force: true });
};

export const loadSession = (): Promise<SessionState> =>
  enqueue(async () => {
    const raw = await fs.readFile(sessionFilePath(), 'utf8').catch(() => null);
    if (raw === null) {
      imageIndex = new Map();
      return emptySession();
    }

    const stored = parseStoredSession(raw);
    if (!stored) {
      console.warn('[quick-update] current-session.json was unreadable; starting empty.');
      imageIndex = new Map();
      return emptySession();
    }

    const directory = imagesDirPath();
    const nextIndex = new Map<string, string>();
    const updates = [];

    for (const update of stored.updates) {
      let screenshot: string | null = null;

      if (update.screenshotFile) {
        const file = path.join(directory, update.screenshotFile);
        const buffer = await fs.readFile(file).catch(() => null);

        if (buffer) {
          const extension = path.extname(update.screenshotFile).slice(1).toLowerCase();
          const mime = extension === 'jpg' ? 'jpeg' : extension || 'png';
          screenshot = `data:image/${mime};base64,${buffer.toString('base64')}`;
          nextIndex.set(update.id, update.screenshotFile);
        } else {
          // One missing image must not cost the user the rest of the session.
          console.warn(`[quick-update] Missing screenshot for update ${update.id}.`);
        }
      }

      updates.push({ id: update.id, note: update.note, screenshot });
    }

    imageIndex = nextIndex;
    return { updates, summary: stored.summary };
  });

export const saveSession = (payload: SessionPayload): Promise<string[]> =>
  enqueue(async () => {
    const isEmpty = payload.updates.length === 0 && payload.summary.trim().length === 0;

    // An empty session and no session are the same thing here. Deleting rather
    // than writing an empty file is what stops a late autosave from resurrecting
    // a session the user just cleared.
    if (isEmpty) {
      await removeSessionFiles();
      return [];
    }

    const directory = imagesDirPath();
    await fs.mkdir(directory, { recursive: true });

    const nextIndex = new Map<string, string>();
    const records: StoredUpdate[] = [];

    for (const update of payload.updates) {
      let file: string | null = null;

      if (update.screenshotStored) {
        file = imageIndex.get(update.id) ?? null;
      }

      if (!file && update.screenshot) {
        const decoded = decodeDataUrl(update.screenshot);
        if (decoded) {
          file = `${randomUUID()}.${decoded.extension}`;
          await fs.writeFile(path.join(directory, file), decoded.buffer);
        } else {
          console.warn(`[quick-update] Unsupported screenshot data for update ${update.id}.`);
        }
      }

      if (file) nextIndex.set(update.id, file);
      records.push({ id: update.id, note: update.note, screenshotFile: file });
    }

    const body = JSON.stringify(
      { version: FORMAT_VERSION, updates: records, summary: payload.summary },
      null,
      2,
    );

    // Write then rename so a crash mid-write cannot leave truncated JSON behind.
    await fs.writeFile(tempFilePath(), body, 'utf8');
    await fs.rename(tempFilePath(), sessionFilePath());

    imageIndex = nextIndex;

    const keep = new Set(nextIndex.values());
    const existing = await fs.readdir(directory).catch(() => [] as string[]);
    await Promise.all(
      existing
        .filter((name) => !keep.has(name))
        .map((name) => fs.rm(path.join(directory, name), { force: true }).catch(() => undefined)),
    );

    return [...nextIndex.keys()];
  });

export const clearSession = (): Promise<void> => enqueue(removeSessionFiles);
