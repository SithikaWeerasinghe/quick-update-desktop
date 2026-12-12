import { app } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  PromptAttachmentManifestEntry,
  PromptTemplate,
  ReferenceLink,
  ScreenshotAttachment,
  ScreenshotRole,
  SessionPayload,
  SessionPayloadScreenshot,
  SessionState,
  ThemeMode,
  Update,
} from './types/session';
import {
  DEFAULT_PROMPT_TEMPLATE,
  isValidPromptTemplate,
} from './utils/prompt-generator';
import { DEFAULT_THEME, isValidThemeMode } from './utils/theme';
import {
  MAX_REFERENCES_PER_UPDATE,
  MAX_SCREENSHOTS_PER_UPDATE,
  getPrimaryScreenshot,
  sanitizeReferenceLinks,
  validateReferenceUrl,
} from './utils/update-model';

const SESSION_FILE = 'current-session.json';
const PREFERENCES_FILE = 'preferences.json';
const IMAGES_DIR = 'session-images';
const FORMAT_VERSION = 3;

const MAX_UPDATES = 500;
const MAX_NOTE_LENGTH = 20_000;
const MAX_SUMMARY_LENGTH = 200_000;
const MAX_PROMPT_LENGTH = 400_000;
const MAX_SCREENSHOT_LENGTH = 25_000_000;
const MAX_ID_LENGTH = 100;
const MAX_TIMESTAMP_LENGTH = 100;
const MAX_HASH_LENGTH = 200;
const MAX_MANIFEST_ENTRIES = 2_000;

const DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/;

const EXTENSIONS: Record<string, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
};

interface StoredScreenshot {
  id: string;
  role: ScreenshotRole;
  file: string;
  createdAt: string;
}

interface StoredUpdate {
  id: string;
  createdAt: string;
  note: string;
  evidenceScreenshots: StoredScreenshot[];
  referenceScreenshots: StoredScreenshot[];
  referenceUrls: ReferenceLink[];
  /** Kept in stored JSON so legacy readers see the first screenshot file if any. */
  screenshotFile: string | null;
}

interface ParsedStoredSession {
  updates: StoredUpdate[];
  summary: string;
  generatedPrompt: string;
  selectedTemplate: PromptTemplate;
  promptSnapshotHash: string;
  attachmentManifest: PromptAttachmentManifestEntry[];
  theme?: ThemeMode;
}

/**
 * Maps a screenshot attachment ID (and legacy update ID) to the image filename
 * already written on disk so subsequent saves never re-write or delete existing images.
 */
let imageIndex = new Map<string, string>();

/** Optional override used by automated tests so they never touch the live userData directory. */
let customUserDataPath: string | null = null;

/** Serialises every disk operation so a save can never interleave with a clear. */
let queue: Promise<unknown> = Promise.resolve();

const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
  const result = queue.then(task, task);
  queue = result.catch((): undefined => undefined);
  return result;
};

/**
 * Waits for all queued session disk operations currently in flight to complete.
 * Used during application shutdown so pending writes never get cut off mid-write.
 */
export const waitForPendingSessionOperations = async (): Promise<void> => {
  await queue.catch((): undefined => undefined);
};

const getUserDataDir = (): string => {
  if (customUserDataPath) return customUserDataPath;
  return app.getPath('userData');
};

/**
 * Configures an explicit storage root directory (used by automated tests) or
 * resets to Electron's `app.getPath('userData')` when `null`.
 */
export const setSessionStorageRootForTesting = (dir: string | null): void => {
  customUserDataPath = dir;
  imageIndex = new Map();
};

const sessionFilePath = () => path.join(getUserDataDir(), SESSION_FILE);
const tempFilePath = () => `${sessionFilePath()}.tmp`;
const preferencesFilePath = () => path.join(getUserDataDir(), PREFERENCES_FILE);
const tempPreferencesFilePath = () => `${preferencesFilePath()}.tmp`;
const imagesDirPath = () => path.join(getUserDataDir(), IMAGES_DIR);

const readStoredThemePreference = async (): Promise<ThemeMode | undefined> => {
  const raw = await fs.readFile(preferencesFilePath(), 'utf8').catch((): null => null);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (isValidThemeMode(parsed?.theme)) return parsed.theme;
  } catch {
    // Ignore corrupted preferences file and fallback cleanly.
  }
  return undefined;
};

const writeStoredThemePreference = async (theme: ThemeMode): Promise<void> => {
  await fs.mkdir(getUserDataDir(), { recursive: true });
  const body = JSON.stringify({ theme }, null, 2);
  await fs.writeFile(tempPreferencesFilePath(), body, 'utf8');
  await fs.rename(tempPreferencesFilePath(), preferencesFilePath());
};

const emptySession = (theme: ThemeMode = DEFAULT_THEME): SessionState => ({
  updates: [],
  summary: '',
  generatedPrompt: '',
  selectedTemplate: DEFAULT_PROMPT_TEMPLATE,
  promptSnapshotHash: '',
  attachmentManifest: [],
  theme,
});

const isSafeId = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_ID_LENGTH;

const isSafeTimestamp = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_TIMESTAMP_LENGTH;

const isSafeFilename = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  path.basename(value) === value &&
  /^[a-z\d_-][a-z\d_.-]*\.(?:png|jpe?g|webp|gif)$/i.test(value) &&
  !value.includes('..') &&
  !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(value);

const decodeDataUrl = (value: string): { buffer: Buffer; extension: string } | null => {
  const match = DATA_URL_PATTERN.exec(value);
  if (!match) return null;

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) return null;

  return { buffer, extension: EXTENSIONS[match[1]] ?? 'png' };
};

const isValidManifestEntry = (
  value: unknown,
): value is PromptAttachmentManifestEntry => {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  if (!isSafeId(entry.attachmentId)) return false;
  if (!isSafeId(entry.updateId)) return false;
  if (
    typeof entry.updateNumber !== 'number' ||
    !Number.isInteger(entry.updateNumber) ||
    entry.updateNumber < 1 ||
    entry.updateNumber > MAX_UPDATES
  ) {
    return false;
  }
  if (entry.role !== 'evidence' && entry.role !== 'reference') return false;
  if (
    typeof entry.label !== 'string' ||
    !/^[ER]\d{2,}$/.test(entry.label)
  ) {
    return false;
  }
  return true;
};

const sanitizeManifestList = (
  raw: unknown,
): PromptAttachmentManifestEntry[] => {
  if (!Array.isArray(raw)) return [];
  const result: PromptAttachmentManifestEntry[] = [];
  for (const item of raw) {
    if (!isValidManifestEntry(item)) continue;
    result.push({
      attachmentId: item.attachmentId,
      updateId: item.updateId,
      updateNumber: item.updateNumber,
      role: item.role,
      label: item.label,
    });
    if (result.length >= MAX_MANIFEST_ENTRIES) break;
  }
  return result;
};

const isValidPayloadScreenshot = (
  entry: unknown,
  expectedRole?: ScreenshotRole,
): entry is SessionPayloadScreenshot => {
  if (typeof entry !== 'object' || entry === null) return false;

  const shot = entry as Record<string, unknown>;
  if (!isSafeId(shot.id)) return false;
  if (shot.role !== 'evidence' && shot.role !== 'reference') return false;
  if (expectedRole && shot.role !== expectedRole) return false;
  if (typeof shot.stored !== 'boolean') return false;
  if (shot.createdAt !== undefined && !isSafeTimestamp(shot.createdAt)) return false;

  if (shot.dataUrl === null) {
    return shot.stored === true;
  }

  return (
    typeof shot.dataUrl === 'string' &&
    shot.dataUrl.length > 0 &&
    shot.dataUrl.length <= MAX_SCREENSHOT_LENGTH
  );
};

const isValidPayloadScreenshotList = (
  value: unknown,
  expectedRole?: ScreenshotRole,
): value is SessionPayloadScreenshot[] => {
  if (!Array.isArray(value)) return false;
  if (value.length > MAX_SCREENSHOTS_PER_UPDATE) return false;
  return value.every((item) => isValidPayloadScreenshot(item, expectedRole));
};

const isValidPayloadReferenceUrls = (value: unknown): value is ReferenceLink[] => {
  if (!Array.isArray(value)) return false;
  if (value.length > MAX_REFERENCES_PER_UPDATE) return false;

  const seenUrls = new Set<string>();

  for (const item of value) {
    if (typeof item !== 'object' || item === null) return false;
    const link = item as Record<string, unknown>;
    if (link.id !== undefined && !isSafeId(link.id)) return false;

    const validation = validateReferenceUrl(link.url, link.label);
    if (!validation.ok || !validation.url) return false;

    // Prevent duplicate URLs within an update.
    if (seenUrls.has(validation.url)) return false;
    seenUrls.add(validation.url);
  }

  return true;
};

/** Guards against a malformed or hostile payload before anything touches disk. */
export const isValidSessionPayload = (value: unknown): value is SessionPayload => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Record<string, unknown>;
  if (candidate.summary !== undefined) {
    if (typeof candidate.summary !== 'string') return false;
    if (candidate.summary.length > MAX_SUMMARY_LENGTH) return false;
  }

  if (candidate.generatedPrompt !== undefined) {
    if (typeof candidate.generatedPrompt !== 'string') return false;
    if (candidate.generatedPrompt.length > MAX_PROMPT_LENGTH) return false;
  }

  if (candidate.selectedTemplate !== undefined) {
    if (!isValidPromptTemplate(candidate.selectedTemplate)) return false;
  }

  if (candidate.theme !== undefined) {
    if (!isValidThemeMode(candidate.theme)) return false;
  }

  if (candidate.promptSnapshotHash !== undefined) {
    if (
      typeof candidate.promptSnapshotHash !== 'string' ||
      candidate.promptSnapshotHash.length > MAX_HASH_LENGTH
    ) {
      return false;
    }
  }

  if (candidate.attachmentManifest !== undefined) {
    if (
      !Array.isArray(candidate.attachmentManifest) ||
      candidate.attachmentManifest.length > MAX_MANIFEST_ENTRIES ||
      !candidate.attachmentManifest.every(isValidManifestEntry)
    ) {
      return false;
    }
  }

  if (!Array.isArray(candidate.updates)) return false;
  if (candidate.updates.length > MAX_UPDATES) return false;

  return candidate.updates.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false;

    const update = entry as Record<string, unknown>;
    if (!isSafeId(update.id)) return false;
    if (update.createdAt !== undefined && !isSafeTimestamp(update.createdAt)) return false;
    if (typeof update.note !== 'string' || update.note.length > MAX_NOTE_LENGTH) return false;

    const hasExpandedFields =
      update.evidenceScreenshots !== undefined ||
      update.referenceScreenshots !== undefined ||
      update.referenceUrls !== undefined;

    if (update.evidenceScreenshots !== undefined) {
      if (!isValidPayloadScreenshotList(update.evidenceScreenshots, 'evidence')) return false;
    }

    if (update.referenceScreenshots !== undefined) {
      if (!isValidPayloadScreenshotList(update.referenceScreenshots, 'reference')) return false;
    }

    if (update.referenceUrls !== undefined) {
      if (!isValidPayloadReferenceUrls(update.referenceUrls)) return false;
    }

    // Legacy single-screenshot payload fields remain valid when present.
    if (update.screenshotStored !== undefined && typeof update.screenshotStored !== 'boolean') {
      return false;
    }
    if (update.screenshot !== undefined && update.screenshot !== null) {
      if (
        typeof update.screenshot !== 'string' ||
        update.screenshot.length > MAX_SCREENSHOT_LENGTH
      ) {
        return false;
      }
    }

    if (!hasExpandedFields) {
      // Pure v1 legacy payload shape requires `screenshotStored: boolean` and `screenshot: string | null`.
      if (typeof update.screenshotStored !== 'boolean') return false;
      if (
        update.screenshot !== null &&
        (typeof update.screenshot !== 'string' ||
          update.screenshot.length > MAX_SCREENSHOT_LENGTH)
      ) {
        return false;
      }
    }

    return true;
  });
};

const parseStoredScreenshots = (
  rawList: unknown,
  fallbackRole: ScreenshotRole,
  fallbackCreatedAt: string,
): StoredScreenshot[] => {
  if (!Array.isArray(rawList)) return [];

  const result: StoredScreenshot[] = [];

  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) continue;
    const candidate = item as Record<string, unknown>;

    const rawFile =
      typeof candidate.file === 'string'
        ? candidate.file
        : typeof candidate.screenshotFile === 'string'
          ? candidate.screenshotFile
          : null;
    if (!isSafeFilename(rawFile)) continue;

    const id = isSafeId(candidate.id) ? candidate.id.trim() : randomUUID();
    const role: ScreenshotRole =
      candidate.role === 'reference'
        ? 'reference'
        : candidate.role === 'evidence'
          ? 'evidence'
          : fallbackRole;
    const createdAt = isSafeTimestamp(candidate.createdAt)
      ? candidate.createdAt
      : fallbackCreatedAt;

    result.push({ id, role, file: rawFile, createdAt });
    if (result.length >= MAX_SCREENSHOTS_PER_UPDATE) break;
  }

  return result;
};

const parseStoredSession = (raw: string): ParsedStoredSession | null => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) return null;

  const candidate = parsed as Record<string, unknown>;
  if (!Array.isArray(candidate.updates)) return null;

  // Missing or non-string summary in malformed/hand-edited files falls back safely to ''.
  const summary =
    typeof candidate.summary === 'string' && candidate.summary.length <= MAX_SUMMARY_LENGTH
      ? candidate.summary
      : '';

  const generatedPrompt =
    typeof candidate.generatedPrompt === 'string' &&
    candidate.generatedPrompt.length <= MAX_PROMPT_LENGTH
      ? candidate.generatedPrompt
      : '';

  const selectedTemplate: PromptTemplate = isValidPromptTemplate(
    candidate.selectedTemplate,
  )
    ? candidate.selectedTemplate
    : DEFAULT_PROMPT_TEMPLATE;

  const promptSnapshotHash =
    typeof candidate.promptSnapshotHash === 'string' &&
    candidate.promptSnapshotHash.length <= MAX_HASH_LENGTH
      ? candidate.promptSnapshotHash
      : '';

  const attachmentManifest = sanitizeManifestList(candidate.attachmentManifest);
  const theme = isValidThemeMode(candidate.theme) ? candidate.theme : undefined;

  const fallbackTimestamp = new Date().toISOString();
  const updates: StoredUpdate[] = [];

  for (const entry of candidate.updates) {
    if (typeof entry !== 'object' || entry === null) continue;

    const update = entry as Record<string, unknown>;
    if (!isSafeId(update.id)) continue;

    const id = update.id;
    const note =
      typeof update.note === 'string' ? update.note.slice(0, MAX_NOTE_LENGTH) : '';
    const createdAt = isSafeTimestamp(update.createdAt)
      ? update.createdAt
      : fallbackTimestamp;

    const evidenceScreenshots = parseStoredScreenshots(
      update.evidenceScreenshots,
      'evidence',
      createdAt,
    );
    const referenceScreenshots = parseStoredScreenshots(
      update.referenceScreenshots,
      'reference',
      createdAt,
    );

    // Also support unified `screenshots` array if present in any intermediate format.
    if (
      evidenceScreenshots.length === 0 &&
      referenceScreenshots.length === 0 &&
      Array.isArray(update.screenshots)
    ) {
      for (const shot of parseStoredScreenshots(update.screenshots, 'evidence', createdAt)) {
        if (shot.role === 'reference') {
          referenceScreenshots.push(shot);
        } else {
          evidenceScreenshots.push(shot);
        }
      }
    }

    const legacyFile = isSafeFilename(update.screenshotFile) ? update.screenshotFile : null;

    // Legacy v1 migration: existing single `screenshotFile` defaults to an Evidence screenshot.
    if (
      legacyFile &&
      evidenceScreenshots.length === 0 &&
      referenceScreenshots.length === 0
    ) {
      evidenceScreenshots.push({
        id: `${id}:legacy-evidence`,
        role: 'evidence',
        file: legacyFile,
        createdAt,
      });
    }

    const referenceUrls = Array.isArray(update.referenceUrls)
      ? sanitizeReferenceLinks(update.referenceUrls)
      : [];

    const primaryFile =
      evidenceScreenshots[0]?.file ?? referenceScreenshots[0]?.file ?? legacyFile;

    updates.push({
      id,
      createdAt,
      note,
      evidenceScreenshots,
      referenceScreenshots,
      referenceUrls,
      screenshotFile: primaryFile ?? null,
    });

    if (updates.length >= MAX_UPDATES) break;
  }

  return {
    updates,
    summary,
    generatedPrompt,
    selectedTemplate,
    promptSnapshotHash,
    attachmentManifest,
    theme,
  };
};

/**
 * Removes session update files and screenshots while preserving `preferences.json`
 * (user theme preference) and any unrelated userData files.
 */
const removeSessionFiles = async () => {
  imageIndex = new Map();
  await fs.rm(tempFilePath(), { force: true });
  await fs.rm(sessionFilePath(), { force: true });
  await fs.rm(imagesDirPath(), { recursive: true, force: true });
};

const readScreenshotAttachmentFromDisk = async (
  directory: string,
  storedShot: StoredScreenshot,
  updateId: string,
  nextIndex: Map<string, string>,
): Promise<ScreenshotAttachment | null> => {
  const file = path.join(directory, storedShot.file);
  const info = await fs.lstat(file).catch((): null => null);
  const buffer = info?.isFile() && info.size <= Math.floor(MAX_SCREENSHOT_LENGTH * 3 / 4)
    ? await fs.readFile(file).catch((): null => null)
    : null;

  if (!buffer) {
    // One missing image must not cost the user the rest of the session.
    console.warn(
      `[quick-update] Missing screenshot (${storedShot.file}) for update ${updateId}.`,
    );
    return null;
  }

  const extension = path.extname(storedShot.file).slice(1).toLowerCase();
  const mime = extension === 'jpg' ? 'jpeg' : extension || 'png';
  const dataUrl = `data:image/${mime};base64,${buffer.toString('base64')}`;

  nextIndex.set(storedShot.id, storedShot.file);
  if (!nextIndex.has(updateId)) {
    nextIndex.set(updateId, storedShot.file);
  }

  return {
    id: storedShot.id,
    role: storedShot.role,
    dataUrl,
    createdAt: storedShot.createdAt,
  };
};

export const loadSession = (): Promise<SessionState> =>
  enqueue(async () => {
    const preferredTheme = await readStoredThemePreference();
    const raw = await fs.readFile(sessionFilePath(), 'utf8').catch((): null => null);
    if (raw === null) {
      imageIndex = new Map();
      return emptySession(preferredTheme ?? DEFAULT_THEME);
    }

    const stored = parseStoredSession(raw);
    if (!stored) {
      console.warn('[quick-update] current-session.json was unreadable; starting empty.');
      imageIndex = new Map();
      return emptySession(preferredTheme ?? DEFAULT_THEME);
    }

    const directory = imagesDirPath();
    const imageDirectoryAvailable = (await fs.lstat(directory).catch((): null => null))?.isDirectory();
    const nextIndex = new Map<string, string>();
    const updates: Update[] = [];

    for (const storedUpdate of stored.updates) {
      const evidenceScreenshots: ScreenshotAttachment[] = [];
      const referenceScreenshots: ScreenshotAttachment[] = [];

      for (const shot of imageDirectoryAvailable ? storedUpdate.evidenceScreenshots : []) {
        const attachment = await readScreenshotAttachmentFromDisk(
          directory,
          shot,
          storedUpdate.id,
          nextIndex,
        );
        if (attachment) evidenceScreenshots.push(attachment);
      }

      for (const shot of imageDirectoryAvailable ? storedUpdate.referenceScreenshots : []) {
        const attachment = await readScreenshotAttachmentFromDisk(
          directory,
          shot,
          storedUpdate.id,
          nextIndex,
        );
        if (attachment) referenceScreenshots.push(attachment);
      }

      updates.push({
        id: storedUpdate.id,
        createdAt: storedUpdate.createdAt,
        note: storedUpdate.note,
        evidenceScreenshots,
        referenceScreenshots,
        referenceUrls: storedUpdate.referenceUrls,
        screenshot: getPrimaryScreenshot(evidenceScreenshots, referenceScreenshots),
      });
    }

    imageIndex = nextIndex;
    const resolvedTheme =
      preferredTheme ?? stored.theme ?? DEFAULT_THEME;

    return {
      updates,
      summary: stored.summary,
      generatedPrompt: stored.generatedPrompt,
      selectedTemplate: stored.selectedTemplate,
      promptSnapshotHash: stored.promptSnapshotHash,
      attachmentManifest: stored.attachmentManifest,
      theme: resolvedTheme,
    };
  });

const normalizePayloadUpdateScreenshots = (
  update: SessionPayload['updates'][number],
  fallbackTimestamp: string,
): {
  evidence: SessionPayloadScreenshot[];
  reference: SessionPayloadScreenshot[];
} => {
  const hasNewArrays =
    Array.isArray(update.evidenceScreenshots) || Array.isArray(update.referenceScreenshots);

  if (hasNewArrays) {
    return {
      evidence: update.evidenceScreenshots ?? [],
      reference: update.referenceScreenshots ?? [],
    };
  }

  // Legacy single-screenshot payload fallback: defaults to Evidence role.
  if (update.screenshotStored || update.screenshot) {
    const legacyAttachmentId = `${update.id}:legacy-evidence`;
    return {
      evidence: [
        {
          id: legacyAttachmentId,
          role: 'evidence',
          dataUrl: update.screenshot ?? null,
          stored: Boolean(update.screenshotStored),
          createdAt: update.createdAt ?? fallbackTimestamp,
        },
      ],
      reference: [],
    };
  }

  return { evidence: [], reference: [] };
};

const persistPayloadScreenshot = async (
  directory: string,
  shot: SessionPayloadScreenshot,
  updateId: string,
  fallbackTimestamp: string,
  nextIndex: Map<string, string>,
): Promise<StoredScreenshot | null> => {
  let file: string | null = null;

  if (shot.stored) {
    // Check attachment ID first, then fallback to legacy updateId lookup.
    file = imageIndex.get(shot.id) ?? imageIndex.get(updateId) ?? null;
  }

  if (!file && shot.dataUrl) {
    const decoded = decodeDataUrl(shot.dataUrl);
    if (decoded) {
      file = `${randomUUID()}.${decoded.extension}`;
      await fs.writeFile(path.join(directory, file), decoded.buffer);
    } else {
      console.warn(
        `[quick-update] Unsupported screenshot data for attachment ${shot.id} on update ${updateId}.`,
      );
    }
  }

  if (!file) return null;

  nextIndex.set(shot.id, file);
  if (!nextIndex.has(updateId)) {
    nextIndex.set(updateId, file);
  }

  return {
    id: shot.id,
    role: shot.role,
    file,
    createdAt: isSafeTimestamp(shot.createdAt) ? shot.createdAt : fallbackTimestamp,
  };
};

export const saveSession = (payload: SessionPayload): Promise<string[]> =>
  enqueue(async () => {
    const existingRaw = await fs.readFile(sessionFilePath(), 'utf8').catch((): null => null);
    const parsedExisting = existingRaw ? parseStoredSession(existingRaw) : null;
    const storedPrefTheme = await readStoredThemePreference();

    const theme: ThemeMode = isValidThemeMode(payload.theme)
      ? payload.theme
      : storedPrefTheme ?? parsedExisting?.theme ?? DEFAULT_THEME;

    // Persist theme preference in preferences.json so it survives even when session is cleared.
    await writeStoredThemePreference(theme).catch((): undefined => undefined);

    // Preserve any previously saved legacy summary if the incoming payload omits `summary`
    // so legacy summaries are never silently lost when saving generated prompts.
    const summary =
      typeof payload.summary === 'string'
        ? payload.summary
        : parsedExisting?.summary ?? '';

    const generatedPrompt =
      typeof payload.generatedPrompt === 'string'
        ? payload.generatedPrompt
        : parsedExisting?.generatedPrompt ?? '';

    const selectedTemplate: PromptTemplate = isValidPromptTemplate(
      payload.selectedTemplate,
    )
      ? payload.selectedTemplate
      : parsedExisting?.selectedTemplate ?? DEFAULT_PROMPT_TEMPLATE;

    const promptSnapshotHash =
      typeof payload.promptSnapshotHash === 'string'
        ? payload.promptSnapshotHash
        : parsedExisting?.promptSnapshotHash ?? '';

    const attachmentManifest =
      payload.attachmentManifest !== undefined
        ? sanitizeManifestList(payload.attachmentManifest)
        : parsedExisting?.attachmentManifest ?? [];

    const isEmpty =
      payload.updates.length === 0 &&
      summary.trim().length === 0 &&
      generatedPrompt.trim().length === 0;

    // An empty session and no session are the same thing here. Deleting rather
    // than writing an empty file is what stops a late autosave from resurrecting
    // a session the user just cleared.
    if (isEmpty) {
      await removeSessionFiles();
      return [];
    }

    const directory = imagesDirPath();
    await fs.mkdir(directory, { recursive: true });
    if (!(await fs.lstat(directory)).isDirectory()) {
      throw new Error('The screenshot storage path is not a regular directory.');
    }

    // Seed `imageIndex` from disk if `saveSession` is called before `loadSession`
    // in the current process so existing images are never orphaned or lost.
    if (imageIndex.size === 0 && parsedExisting) {
      for (const existingUpdate of parsedExisting.updates) {
        for (const shot of [
          ...existingUpdate.evidenceScreenshots,
          ...existingUpdate.referenceScreenshots,
        ]) {
          imageIndex.set(shot.id, shot.file);
          if (!imageIndex.has(existingUpdate.id)) {
            imageIndex.set(existingUpdate.id, shot.file);
          }
        }
      }
    }

    const fallbackTimestamp = new Date().toISOString();
    const nextIndex = new Map<string, string>();
    const records: StoredUpdate[] = [];

    for (const update of payload.updates) {
      const createdAt = isSafeTimestamp(update.createdAt)
        ? update.createdAt
        : fallbackTimestamp;
      const { evidence, reference } = normalizePayloadUpdateScreenshots(
        update,
        createdAt,
      );

      const storedEvidence: StoredScreenshot[] = [];
      for (const shot of evidence) {
        const persisted = await persistPayloadScreenshot(
          directory,
          shot,
          update.id,
          createdAt,
          nextIndex,
        );
        if (persisted) storedEvidence.push(persisted);
      }

      const storedReference: StoredScreenshot[] = [];
      for (const shot of reference) {
        const persisted = await persistPayloadScreenshot(
          directory,
          shot,
          update.id,
          createdAt,
          nextIndex,
        );
        if (persisted) storedReference.push(persisted);
      }

      const referenceUrls = Array.isArray(update.referenceUrls)
        ? sanitizeReferenceLinks(update.referenceUrls)
        : [];

      const primaryFile =
        storedEvidence[0]?.file ?? storedReference[0]?.file ?? null;

      records.push({
        id: update.id,
        createdAt,
        note: update.note,
        evidenceScreenshots: storedEvidence,
        referenceScreenshots: storedReference,
        referenceUrls,
        screenshotFile: primaryFile,
      });
    }

    const body = JSON.stringify(
      {
        version: FORMAT_VERSION,
        updates: records,
        summary,
        generatedPrompt,
        selectedTemplate,
        promptSnapshotHash,
        attachmentManifest,
        theme,
      },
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
        .map((name) =>
          fs.rm(path.join(directory, name), { force: true }).catch((): undefined => undefined),
        ),
    );

    return [...nextIndex.keys()];
  });

export const clearSession = (): Promise<void> => enqueue(removeSessionFiles);
