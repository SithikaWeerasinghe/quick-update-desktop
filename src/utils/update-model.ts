import type {
  ReferenceLink,
  ScreenshotAttachment,
  ScreenshotRole,
  Update,
} from '../types/session';

export const MAX_REFERENCE_URL_LENGTH = 2_048;
export const MAX_REFERENCE_LABEL_LENGTH = 200;
export const MAX_REFERENCES_PER_UPDATE = 50;
export const MAX_SCREENSHOTS_PER_UPDATE = 50;

export interface ReferenceUrlValidationResult {
  ok: boolean;
  url?: string;
  label?: string;
  error?: string;
}

export interface AssignedAttachmentLabel {
  attachmentId: string;
  updateId: string;
  role: ScreenshotRole;
  /** Deterministic human-readable label such as E01, E02, R01, R02. */
  label: string;
}

const generateId = (): string => {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

/**
 * Formats a 1-based attachment sequence index and role into a deterministic
 * human-readable label (`E01`, `E02`, `R01`, `R02`, etc.).
 */
export const formatAttachmentLabel = (role: ScreenshotRole, sequenceNumber: number): string => {
  const prefix = role === 'reference' ? 'R' : 'E';
  const safeNumber = Math.max(1, Math.trunc(sequenceNumber));
  return `${prefix}${String(safeNumber).padStart(2, '0')}`;
};

/**
 * Counts existing committed evidence and reference screenshots across an ordered
 * list of updates so uncommitted draft attachments can be labeled with their
 * projected sequence numbers (`Draft E03`, `Draft R02`, etc.) without colliding
 * with committed labels (`E01`, `E02`).
 */
export const countCommittedScreenshots = (
  updates: readonly Update[],
): { evidenceCount: number; referenceCount: number } => {
  let evidenceCount = 0;
  let referenceCount = 0;

  for (const update of updates) {
    evidenceCount += update.evidenceScreenshots.length;
    referenceCount += update.referenceScreenshots.length;
  }

  return { evidenceCount, referenceCount };
};

/**
 * Formats an uncommitted draft screenshot label (`Draft E03`, `Draft R02`, etc.)
 * using the current committed count as an offset so draft badges can never be
 * confused with committed screenshot badges.
 */
export const formatDraftAttachmentLabel = (
  role: ScreenshotRole,
  draftIndexZeroBased: number,
  committedRoleCount = 0,
): string => {
  const projectedSequence = Math.max(1, committedRoleCount + draftIndexZeroBased + 1);
  return `Draft ${formatAttachmentLabel(role, projectedSequence)}`;
};

/**
 * Assigns deterministic human-readable labels (`E01`, `E02`, ..., `R01`, `R02`, ...)
 * across an ordered list of updates while keeping each attachment tied to its update.
 */
export const assignAttachmentLabels = (updates: readonly Update[]): AssignedAttachmentLabel[] => {
  const labels: AssignedAttachmentLabel[] = [];
  let evidenceCount = 0;
  let referenceCount = 0;

  for (const update of updates) {
    for (const shot of update.evidenceScreenshots) {
      evidenceCount += 1;
      labels.push({
        attachmentId: shot.id,
        updateId: update.id,
        role: 'evidence',
        label: formatAttachmentLabel('evidence', evidenceCount),
      });
    }

    for (const shot of update.referenceScreenshots) {
      referenceCount += 1;
      labels.push({
        attachmentId: shot.id,
        updateId: update.id,
        role: 'reference',
        label: formatAttachmentLabel('reference', referenceCount),
      });
    }
  }

  return labels;
};

/**
 * Validates and normalises a reference URL without ever fetching the website.
 * - Allows HTTP and HTTPS only.
 * - Rejects malformed URLs, embedded credentials, or unsafe schemes.
 * - Normalises optional labels (trimming whitespace and omitting empty strings).
 */
export const validateReferenceUrl = (
  rawUrl: unknown,
  rawLabel?: unknown,
): ReferenceUrlValidationResult => {
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: 'Reference URL must be a string.' };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Reference URL cannot be empty.' };
  }
  if (trimmed.length > MAX_REFERENCE_URL_LENGTH) {
    return { ok: false, error: 'Reference URL is too long.' };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, error: 'Reference URL must not contain whitespace.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Reference URL is malformed.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only HTTP and HTTPS reference URLs are supported.' };
  }

  if (!parsed.hostname || parsed.hostname.trim().length === 0) {
    return { ok: false, error: 'Reference URL must include a valid host.' };
  }

  if (parsed.username !== '' || parsed.password !== '') {
    return { ok: false, error: 'Reference URL must not include embedded credentials.' };
  }

  let normalizedLabel: string | undefined;
  if (rawLabel !== undefined && rawLabel !== null) {
    if (typeof rawLabel !== 'string') {
      return { ok: false, error: 'Reference label must be a string.' };
    }
    const trimmedLabel = rawLabel.trim();
    if (trimmedLabel.length > MAX_REFERENCE_LABEL_LENGTH) {
      return { ok: false, error: 'Reference label is too long.' };
    }
    if (trimmedLabel.length > 0) {
      normalizedLabel = trimmedLabel;
    }
  }

  return {
    ok: true,
    url: parsed.toString(),
    ...(normalizedLabel !== undefined ? { label: normalizedLabel } : {}),
  };
};

export const isValidReferenceUrl = (rawUrl: unknown, rawLabel?: unknown): boolean =>
  validateReferenceUrl(rawUrl, rawLabel).ok;

/**
 * Normalises a URL for duplicate comparison within an update so equivalent HTTP(S)
 * URLs are recognized reliably without network requests.
 */
export const normalizeUrlKey = (rawUrl: string): string | null => {
  const result = validateReferenceUrl(rawUrl);
  return result.ok && result.url ? result.url : null;
};

/**
 * Checks whether an update already contains the given reference URL.
 * When `excludeId` is provided, that reference entry is ignored (for in-place edits).
 */
export const hasDuplicateReferenceUrl = (
  existing: readonly ReferenceLink[],
  candidateUrl: string,
  excludeId?: string,
): boolean => {
  const candidateKey = normalizeUrlKey(candidateUrl);
  if (!candidateKey) return false;

  return existing.some(
    (entry) =>
      entry.id !== excludeId && normalizeUrlKey(entry.url) === candidateKey,
  );
};

/**
 * Switches a screenshot attachment between 'evidence' and 'reference' roles on an
 * update while preserving its ID, image data URL, and creation timestamp.
 */
export const toggleAttachmentRoleInUpdate = (
  update: Update,
  attachmentId: string,
  nextRole?: ScreenshotRole,
): Update => {
  const fromEvidence = update.evidenceScreenshots.find((shot) => shot.id === attachmentId);
  const fromReference = update.referenceScreenshots.find((shot) => shot.id === attachmentId);
  const target = fromEvidence ?? fromReference;
  if (!target) return update;

  const resolvedRole: ScreenshotRole =
    nextRole ?? (target.role === 'evidence' ? 'reference' : 'evidence');
  if (target.role === resolvedRole) return update;

  const targetCollection =
    resolvedRole === 'evidence'
      ? update.evidenceScreenshots
      : update.referenceScreenshots;
  if (targetCollection.length >= MAX_SCREENSHOTS_PER_UPDATE) return update;

  const updatedShot: ScreenshotAttachment = { ...target, role: resolvedRole };
  const remainingEvidence = update.evidenceScreenshots.filter(
    (shot) => shot.id !== attachmentId,
  );
  const remainingReference = update.referenceScreenshots.filter(
    (shot) => shot.id !== attachmentId,
  );

  return syncUpdateLegacyScreenshot({
    ...update,
    evidenceScreenshots:
      resolvedRole === 'evidence'
        ? [...remainingEvidence, updatedShot]
        : remainingEvidence,
    referenceScreenshots:
      resolvedRole === 'reference'
        ? [...remainingReference, updatedShot]
        : remainingReference,
  });
};

/**
 * Updates an existing reference link inside a list, validating HTTP/HTTPS and
 * preventing duplicates against other links in the same list.
 */
export const updateReferenceLinkInList = (
  existing: readonly ReferenceLink[],
  referenceId: string,
  rawUrl: unknown,
  rawLabel?: unknown,
): { ok: boolean; links?: ReferenceLink[]; link?: ReferenceLink; error?: string } => {
  const index = existing.findIndex((item) => item.id === referenceId);
  if (index === -1) {
    return { ok: false, error: 'Reference link not found.' };
  }

  const validation = validateReferenceUrl(rawUrl, rawLabel);
  if (!validation.ok || !validation.url) {
    return { ok: false, error: validation.error ?? 'Invalid reference URL.' };
  }

  if (hasDuplicateReferenceUrl(existing, validation.url, referenceId)) {
    return { ok: false, error: 'This reference URL has already been added.' };
  }

  const updatedLink: ReferenceLink = {
    id: referenceId,
    url: validation.url,
    ...(validation.label !== undefined ? { label: validation.label } : {}),
  };

  const links = existing.map((item) => (item.id === referenceId ? updatedLink : item));
  return { ok: true, links, link: updatedLink };
};

/**
 * Formats an ISO timestamp into a compact local time label (e.g. "21:14") for
 * display on captured update cards.
 */
export const formatUpdateTimestamp = (isoTimestamp: string): string => {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

/**
 * Deduplicates and filters a list of reference links in order, keeping only valid
 * HTTP/HTTPS URLs and dropping duplicates within the same update.
 */
export const sanitizeReferenceLinks = (links: readonly unknown[]): ReferenceLink[] => {
  const seen = new Set<string>();
  const result: ReferenceLink[] = [];

  for (const item of links) {
    if (typeof item !== 'object' || item === null) continue;
    const candidate = item as Record<string, unknown>;
    const validation = validateReferenceUrl(candidate.url, candidate.label);
    if (!validation.ok || !validation.url) continue;

    if (seen.has(validation.url)) continue;
    seen.add(validation.url);

    const id =
      typeof candidate.id === 'string' &&
      candidate.id.trim().length > 0 &&
      candidate.id.length <= 100
        ? candidate.id.trim()
        : generateId();

    result.push({
      id,
      url: validation.url,
      ...(validation.label !== undefined ? { label: validation.label } : {}),
    });

    if (result.length >= MAX_REFERENCES_PER_UPDATE) break;
  }

  return result;
};

/**
 * Creates a screenshot attachment with a stable ID and role.
 */
export const createScreenshotAttachment = (
  dataUrl: string,
  role: ScreenshotRole = 'evidence',
  options?: { id?: string; createdAt?: string },
): ScreenshotAttachment => ({
  id: options?.id && options.id.trim().length > 0 ? options.id : generateId(),
  role,
  dataUrl,
  createdAt:
    options?.createdAt && options.createdAt.trim().length > 0
      ? options.createdAt
      : new Date().toISOString(),
});

/**
 * Returns the primary screenshot data URL for legacy single-screenshot consumers.
 */
export const getPrimaryScreenshot = (
  evidenceScreenshots: readonly ScreenshotAttachment[],
  referenceScreenshots: readonly ScreenshotAttachment[],
): string | null =>
  evidenceScreenshots[0]?.dataUrl ?? referenceScreenshots[0]?.dataUrl ?? null;

/**
 * Keeps `update.screenshot` synchronised with the attachment arrays so legacy
 * single-screenshot consumers always see the current primary screenshot.
 */
export const syncUpdateLegacyScreenshot = (
  update: Omit<Update, 'screenshot'>,
): Update => ({
  ...update,
  screenshot: getPrimaryScreenshot(update.evidenceScreenshots, update.referenceScreenshots),
});

export interface CreateUpdateInit {
  id?: string;
  createdAt?: string;
  note?: string;
  screenshot?: string | null;
  screenshotRole?: ScreenshotRole;
  evidenceScreenshots?: ScreenshotAttachment[];
  referenceScreenshots?: ScreenshotAttachment[];
  referenceUrls?: ReferenceLink[];
}

/**
 * Builds a complete `Update` object with sensible defaults and legacy compatibility.
 */
export const createUpdate = (init: CreateUpdateInit = {}): Update => {
  const id = init.id && init.id.trim().length > 0 ? init.id : generateId();
  const createdAt =
    init.createdAt && init.createdAt.trim().length > 0
      ? init.createdAt
      : new Date().toISOString();
  const note = typeof init.note === 'string' ? init.note : '';

  const evidenceScreenshots = init.evidenceScreenshots
    ? [...init.evidenceScreenshots]
    : [];
  const referenceScreenshots = init.referenceScreenshots
    ? [...init.referenceScreenshots]
    : [];

  if (
    init.screenshot &&
    evidenceScreenshots.length === 0 &&
    referenceScreenshots.length === 0
  ) {
    const role = init.screenshotRole ?? 'evidence';
    const attachment = createScreenshotAttachment(init.screenshot, role, { createdAt });
    if (role === 'reference') {
      referenceScreenshots.push(attachment);
    } else {
      evidenceScreenshots.push(attachment);
    }
  }

  const referenceUrls = init.referenceUrls
    ? sanitizeReferenceLinks(init.referenceUrls)
    : [];

  return syncUpdateLegacyScreenshot({
    id,
    createdAt,
    note,
    evidenceScreenshots,
    referenceScreenshots,
    referenceUrls,
  });
};

/**
 * An update is valid (meaningful) when it contains at least one:
 * - non-empty note
 * - evidence or reference screenshot (including legacy `screenshot`)
 * - valid HTTP/HTTPS reference URL
 */
export const isValidUpdate = (update: Update): boolean => {
  if (update.note.trim().length > 0) return true;

  const hasEvidenceShot = update.evidenceScreenshots.some(
    (shot) => typeof shot.dataUrl === 'string' && shot.dataUrl.trim().length > 0,
  );
  if (hasEvidenceShot) return true;

  const hasReferenceShot = update.referenceScreenshots.some(
    (shot) => typeof shot.dataUrl === 'string' && shot.dataUrl.trim().length > 0,
  );
  if (hasReferenceShot) return true;

  if (typeof update.screenshot === 'string' && update.screenshot.trim().length > 0) {
    return true;
  }

  const hasValidUrl = update.referenceUrls.some((link) =>
    isValidReferenceUrl(link.url, link.label),
  );
  if (hasValidUrl) return true;

  return false;
};
