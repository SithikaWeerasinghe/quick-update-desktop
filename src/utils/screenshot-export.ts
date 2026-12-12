import type {
  PromptAttachmentManifestEntry,
  ScreenshotRole,
  Update,
} from '../types/session';

export const MAX_CLIPBOARD_IMAGE_DATA_URL_LENGTH = 25_000_000;
export const MAX_DECODED_IMAGE_BYTES = 18_750_000;
export const MAX_IMAGE_DIMENSION_PX = 8_192;
export const MAX_IMAGE_PIXEL_AREA = 33_554_432; // ~33.5 MP (e.g. 8K UHD)

/**
 * Contact sheet batching & canvas memory guardrails.
 * - `MAX_SHEET_WIDTH` / `MAX_SHEET_HEIGHT` / `MAX_SHEET_PIXEL_AREA`: prevent oversized
 *   canvas allocations even when users capture 4K/5K screenshots.
 */
export const CONTACT_SHEET_WIDTH = 1_280;
export const MAX_SHEET_HEIGHT = 4_096;
// Leave room for PNG encoding overhead even at four bytes per pixel.
export const MAX_SHEET_PIXEL_AREA = 4_500_000;

export const SHEET_HEADER_HEIGHT = 86;
export const SHEET_OUTER_PADDING = 24;
export const SHEET_CARD_GAP = 20;
export const SHEET_CARD_HEADER_HEIGHT = 38;
export const SHEET_CARD_PADDING = 14;
export const MAX_CARD_IMAGE_HEIGHT = 760;

const IMAGE_DATA_URL_PATTERN =
  /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

export interface ClipboardImageValidationResult {
  ok: boolean;
  mimeType?: string;
  base64Data?: string;
  estimatedBytes?: number;
  width?: number;
  height?: number;
  error?: string;
}

const decodeBase64Prefix = (base64: string, maxChars: number): Uint8Array => {
  const slice = base64.slice(0, Math.min(base64.length, maxChars));
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(slice, 'base64'));
  }
  const binary = atob(slice);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

/**
 * Checks raster signatures and reads dimensions from PNG and GIF headers.
 * Rejects spoofed MIME data URLs whose binary header does not match the declared format.
 */
const inspectRasterHeader = (
  format: string,
  base64Data: string,
): { ok: boolean; width?: number; height?: number; error?: string } => {
  const bytes = decodeBase64Prefix(base64Data, 128);
  if (bytes.length < 10) {
    return { ok: false, error: 'Image binary header is truncated.' };
  }

  if (format === 'png') {
    // PNG magic: 89 50 4E 47 0D 0A 1A 0A, followed by IHDR length(4), 'IHDR'(4), width(4 BE), height(4 BE)
    const isPng =
      bytes.length >= 24 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a &&
      bytes[8] === 0 && bytes[9] === 0 && bytes[10] === 0 && bytes[11] === 13 &&
      bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
    if (!isPng) {
      return { ok: false, error: 'Image payload does not have a valid PNG header.' };
    }
    const width =
      ((bytes[16] << 24) >>> 0) +
      (bytes[17] << 16) +
      (bytes[18] << 8) +
      bytes[19];
    const height =
      ((bytes[20] << 24) >>> 0) +
      (bytes[21] << 16) +
      (bytes[22] << 8) +
      bytes[23];
    return { ok: true, width, height };
  }

  if (format === 'gif') {
    // GIF87a or GIF89a, followed by width (2 LE), height (2 LE)
    const isGif =
      bytes.length >= 10 &&
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38 &&
      (bytes[4] === 0x37 || bytes[4] === 0x39) &&
      bytes[5] === 0x61;
    if (!isGif) {
      return { ok: false, error: 'Image payload does not have a valid GIF header.' };
    }
    const width = bytes[6] | (bytes[7] << 8);
    const height = bytes[8] | (bytes[9] << 8);
    return { ok: true, width, height };
  }

  if (format === 'webp') {
    // 'RIFF'....'WEBP'
    const isWebp =
      bytes.length >= 16 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    if (!isWebp) {
      return { ok: false, error: 'Image payload does not have a valid WEBP header.' };
    }
    return { ok: true };
  }

  if (format === 'jpeg') {
    // JPEG SOI marker: FF D8 FF
    const isJpeg =
      bytes.length >= 4 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff;
    if (!isJpeg) {
      return { ok: false, error: 'Image payload does not have a valid JPEG header.' };
    }
    return { ok: true };
  }

  return { ok: false, error: 'Unsupported raster image format.' };
};

/**
 * Validates a screenshot or contact-sheet image data URL before writing to the
 * operating system clipboard or rendering on a canvas.
 * - Accepts only `data:image/(png|jpeg|webp|gif);base64,...`
 * - Verifies binary magic bytes and header dimensions against spoofed or oversized payloads.
 * - Rejects empty, non-string, malformed base64, or oversized image payloads.
 */
export const validateImageDataUrl = (
  value: unknown,
): ClipboardImageValidationResult => {
  if (typeof value !== 'string') {
    return { ok: false, error: 'Image payload must be a data URL string.' };
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Image payload cannot be empty.' };
  }

  if (trimmed.length > MAX_CLIPBOARD_IMAGE_DATA_URL_LENGTH) {
    return { ok: false, error: 'Image payload exceeds maximum allowed size.' };
  }

  const match = IMAGE_DATA_URL_PATTERN.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: 'Unsupported or malformed image data URL format.',
    };
  }

  const format = match[1];
  const base64Data = match[2];
  // Base64 length must be a multiple of 4 and contain at least a minimal image header.
  if (base64Data.length < 16 || base64Data.length % 4 !== 0) {
    return { ok: false, error: 'Corrupted base64 image payload.' };
  }

  const padding = base64Data.endsWith('==')
    ? 2
    : base64Data.endsWith('=')
      ? 1
      : 0;
  const estimatedBytes = (base64Data.length * 3) / 4 - padding;

  if (estimatedBytes <= 0 || estimatedBytes > MAX_DECODED_IMAGE_BYTES) {
    return { ok: false, error: 'Decoded image size is out of bounds.' };
  }

  const headerCheck = inspectRasterHeader(format, base64Data);
  if (!headerCheck.ok) {
    return { ok: false, error: headerCheck.error ?? 'Invalid image binary header.' };
  }

  if (
    headerCheck.width !== undefined &&
    headerCheck.height !== undefined
  ) {
    if (
      headerCheck.width <= 0 ||
      headerCheck.height <= 0 ||
      headerCheck.width > MAX_IMAGE_DIMENSION_PX ||
      headerCheck.height > MAX_IMAGE_DIMENSION_PX ||
      headerCheck.width * headerCheck.height > MAX_IMAGE_PIXEL_AREA
    ) {
      return {
        ok: false,
        error: 'Image dimensions exceed safe raster bounds.',
      };
    }
  }

  return {
    ok: true,
    mimeType: `image/${format}`,
    base64Data,
    estimatedBytes,
    width: headerCheck.width,
    height: headerCheck.height,
  };
};

export interface ResolvedManifestAttachment {
  attachmentId: string;
  updateId: string;
  updateNumber: number;
  role: ScreenshotRole;
  label: string;
  dataUrl: string;
  createdAt: string;
}

export interface ManifestResolutionResult {
  ok: boolean;
  evidence: ResolvedManifestAttachment[];
  reference: ResolvedManifestAttachment[];
  missingLabels: string[];
  error?: string;
}

export const matchesAttachmentManifest = (
  manifest: readonly PromptAttachmentManifestEntry[],
  expected: readonly PromptAttachmentManifestEntry[],
): boolean => manifest.length === expected.length && manifest.every((item, index) => {
  const entry = expected[index];
  return item.attachmentId === entry.attachmentId &&
    item.updateId === entry.updateId &&
    item.updateNumber === entry.updateNumber &&
    item.label === entry.label &&
    item.role === entry.role;
});

/**
 * Resolves every entry in the prompt's `attachmentManifest` by stable `attachmentId`,
 * `updateId`, and `role` against the current updates in the session.
 * - Never relies on array indices alone.
 * - If any attachment referenced in the manifest was deleted, had its role changed,
 *   or contains corrupted image data, reports `ok: false` and lists `missingLabels`
 *   so mismatched exports cannot occur.
 */
export const resolveManifestAttachments = (
  updates: readonly Update[],
  manifest: readonly PromptAttachmentManifestEntry[],
  expectedManifest?: readonly PromptAttachmentManifestEntry[],
): ManifestResolutionResult => {
  const updateById = new Map<string, Update>();
  for (const update of updates) {
    updateById.set(update.id, update);
  }

  const evidence: ResolvedManifestAttachment[] = [];
  const reference: ResolvedManifestAttachment[] = [];
  const missingLabels: string[] = [];
  const invalidImages: string[] = [];

  for (const entry of manifest) {
    const sourceUpdate = updateById.get(entry.updateId);
    if (!sourceUpdate) {
      missingLabels.push(entry.label);
      continue;
    }

    const pool =
      entry.role === 'reference'
        ? sourceUpdate.referenceScreenshots
        : sourceUpdate.evidenceScreenshots;

    const matchedShot = pool.find(
      (shot) => shot.id === entry.attachmentId && shot.role === entry.role,
    );

    if (!matchedShot) {
      missingLabels.push(entry.label);
      continue;
    }

    const validation = validateImageDataUrl(matchedShot.dataUrl);
    if (!validation.ok) {
      missingLabels.push(entry.label);
      invalidImages.push(`${entry.label}: ${validation.error}`);
      continue;
    }

    const resolved: ResolvedManifestAttachment = {
      attachmentId: entry.attachmentId,
      updateId: entry.updateId,
      updateNumber: entry.updateNumber,
      role: entry.role,
      label: entry.label,
      dataUrl: matchedShot.dataUrl,
      createdAt: matchedShot.createdAt,
    };

    if (entry.role === 'reference') {
      reference.push(resolved);
    } else {
      evidence.push(resolved);
    }
  }

  if (missingLabels.length > 0) {
    return {
      ok: false,
      evidence,
      reference,
      missingLabels,
      error: invalidImages.length > 0
        ? `Screenshot export blocked. ${invalidImages.join(' ')}`
        : `Attachment mismatch for ${missingLabels.join(', ')}. Regenerate the prompt first.`,
    };
  }

  if (expectedManifest && !matchesAttachmentManifest(manifest, expectedManifest)) {
    return {
      ok: false,
      evidence,
      reference,
      missingLabels,
      error: 'The attachment manifest is outdated. Regenerate the prompt before copying.',
    };
  }

  return {
    ok: true,
    evidence,
    reference,
    missingLabels: [],
  };
};

export interface MeasuredManifestAttachment extends ResolvedManifestAttachment {
  naturalWidth: number;
  naturalHeight: number;
}

export interface ContactSheetItemPlacement {
  attachmentId: string;
  label: string;
  updateNumber: number;
  role: ScreenshotRole;
  naturalWidth: number;
  naturalHeight: number;
  cardX: number;
  cardY: number;
  cardWidth: number;
  cardHeight: number;
  imageX: number;
  imageY: number;
  drawWidth: number;
  drawHeight: number;
}

export type ContactSheetGroup = ScreenshotRole | 'all';

export interface ContactSheetBatchLayout {
  role: ContactSheetGroup;
  batchIndex: number;
  totalBatches: number;
  sheetWidth: number;
  sheetHeight: number;
  title: string;
  subtitle: string;
  items: ContactSheetItemPlacement[];
}

/**
 * Pure aspect-ratio-preserving scaling calculation for a single screenshot inside
 * a contact sheet card. Never crops, stretches, or upscales smaller images beyond
 * their natural resolution when they already fit inside the bounding box.
 */
export const calculateFittedDimensions = (
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number,
): { drawWidth: number; drawHeight: number } => {
  const safeW = Math.max(1, Math.round(naturalWidth));
  const safeH = Math.max(1, Math.round(naturalHeight));
  const safeMaxW = Math.max(1, Math.round(maxWidth));
  const safeMaxH = Math.max(1, Math.round(maxHeight));

  const scale = Math.min(1, safeMaxW / safeW, safeMaxH / safeH);
  const drawWidth = Math.max(1, Math.round(safeW * scale));
  const drawHeight = Math.max(1, Math.round(safeH * scale));

  return { drawWidth, drawHeight };
};

export interface BatchSplitOptions {
  maxItemsPerBatch?: number;
  sheetWidth?: number;
  maxSheetHeight?: number;
  maxSheetPixelArea?: number;
  maxCardImageHeight?: number;
}

/**
 * Splits a list of measured screenshots
 * into one or more contact-sheet batches that respect item count, sheet height, and
 * pixel area memory limits while preserving every screenshot in deterministic order.
 */
export const buildContactSheetBatchLayouts = (
  role: ContactSheetGroup,
  attachments: readonly MeasuredManifestAttachment[],
  options: BatchSplitOptions = {},
): ContactSheetBatchLayout[] => {
  if (attachments.length === 0) return [];

  const maxItemsPerBatch = Math.max(1, options.maxItemsPerBatch ?? attachments.length);
  const sheetWidth = Math.max(400, options.sheetWidth ?? CONTACT_SHEET_WIDTH);
  const effectiveMaxHeight = Math.min(
    options.maxSheetHeight ?? MAX_SHEET_HEIGHT,
    MAX_SHEET_HEIGHT,
    Math.floor(Math.min(options.maxSheetPixelArea ?? MAX_SHEET_PIXEL_AREA, MAX_SHEET_PIXEL_AREA) / sheetWidth),
  );

  const cardWidth = sheetWidth - SHEET_OUTER_PADDING * 2;
  const maxImageWidth = cardWidth - SHEET_CARD_PADDING * 2;
  const maxImageHeight = Math.min(
    options.maxCardImageHeight ?? MAX_CARD_IMAGE_HEIGHT,
    effectiveMaxHeight -
      SHEET_HEADER_HEIGHT -
      SHEET_OUTER_PADDING * 2 -
      SHEET_CARD_HEADER_HEIGHT -
      SHEET_CARD_PADDING * 2,
  );
  if (maxImageHeight < 1 || sheetWidth > MAX_IMAGE_DIMENSION_PX) {
    throw new Error('Contact sheet limits leave no room for a screenshot.');
  }

  // First pass: group items into batches without exceeding `maxItemsPerBatch` or `effectiveMaxHeight`.
  const rawBatches: {
    attachment: MeasuredManifestAttachment;
    drawWidth: number;
    drawHeight: number;
    cardHeight: number;
  }[][] = [];

  let currentBatch: {
    attachment: MeasuredManifestAttachment;
    drawWidth: number;
    drawHeight: number;
    cardHeight: number;
  }[] = [];
  let currentHeight = SHEET_HEADER_HEIGHT + SHEET_OUTER_PADDING;

  for (const attachment of attachments) {
    const { drawWidth, drawHeight } = calculateFittedDimensions(
      attachment.naturalWidth,
      attachment.naturalHeight,
      maxImageWidth,
      maxImageHeight,
    );
    const cardHeight =
      SHEET_CARD_HEADER_HEIGHT + drawHeight + SHEET_CARD_PADDING * 2;
    const gap = currentBatch.length > 0 ? SHEET_CARD_GAP : 0;
    const projectedHeight =
      currentHeight + gap + cardHeight + SHEET_OUTER_PADDING;

    const exceedsCount = currentBatch.length >= maxItemsPerBatch;
    const exceedsHeight =
      currentBatch.length > 0 && projectedHeight > effectiveMaxHeight;

    if (exceedsCount || exceedsHeight) {
      rawBatches.push(currentBatch);
      currentBatch = [];
      currentHeight = SHEET_HEADER_HEIGHT + SHEET_OUTER_PADDING;
    }

    const nextGap = currentBatch.length > 0 ? SHEET_CARD_GAP : 0;
    currentBatch.push({ attachment, drawWidth, drawHeight, cardHeight });
    currentHeight += nextGap + cardHeight;
  }

  if (currentBatch.length > 0) {
    rawBatches.push(currentBatch);
  }

  const totalBatches = rawBatches.length;
  const roleHeading =
    role === 'all'
      ? 'ALL SCREENSHOTS'
      : role === 'reference'
      ? 'REFERENCE SCREENSHOTS (Desired Design / Expected Result)'
      : 'EVIDENCE SCREENSHOTS (Current State / Observed Issue)';

  return rawBatches.map((batch, idx) => {
    const batchIndex = idx + 1;
    let cursorY = SHEET_HEADER_HEIGHT;
    const items: ContactSheetItemPlacement[] = [];

    for (const entry of batch) {
      const cardX = SHEET_OUTER_PADDING;
      const cardY = cursorY;
      const imageX =
        cardX +
        SHEET_CARD_PADDING +
        Math.floor((maxImageWidth - entry.drawWidth) / 2);
      const imageY = cardY + SHEET_CARD_HEADER_HEIGHT + SHEET_CARD_PADDING;

      items.push({
        attachmentId: entry.attachment.attachmentId,
        label: entry.attachment.label,
        updateNumber: entry.attachment.updateNumber,
        role: entry.attachment.role,
        naturalWidth: entry.attachment.naturalWidth,
        naturalHeight: entry.attachment.naturalHeight,
        cardX,
        cardY,
        cardWidth,
        cardHeight: entry.cardHeight,
        imageX,
        imageY,
        drawWidth: entry.drawWidth,
        drawHeight: entry.drawHeight,
      });

      cursorY += entry.cardHeight + SHEET_CARD_GAP;
    }

    const sheetHeight =
      cursorY - SHEET_CARD_GAP + SHEET_OUTER_PADDING;
    const firstLabel = items[0]?.label ?? '';
    const lastLabel = items[items.length - 1]?.label ?? '';
    const rangeText =
      items.length === 1 ? firstLabel : `${firstLabel}–${lastLabel}`;
    const batchSuffix =
      totalBatches > 1 ? ` · Batch ${batchIndex} of ${totalBatches}` : '';

    return {
      role,
      batchIndex,
      totalBatches,
      sheetWidth,
      sheetHeight,
      title: `QUICK UPDATE — ${roleHeading}`,
      subtitle: `${items.length} screenshot${items.length === 1 ? '' : 's'} (${rangeText})${batchSuffix}`,
      items,
    };
  });
};

const dimensionCache = new WeakMap<
  ResolvedManifestAttachment,
  { naturalWidth: number; naturalHeight: number }
>();

export const isPromptExportLocked = (
  prompt: string,
  isStale: boolean,
  manifestError: string | null,
): boolean => !prompt.trim() || isStale || Boolean(manifestError);

/**
 * Loads an image element in the browser renderer from a validated data URL.
 */
const loadBrowserImage = (dataUrl: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const validation = validateImageDataUrl(dataUrl);
    if (!validation.ok) {
      reject(new Error(validation.error ?? 'Invalid image data URL.'));
      return;
    }

    const img = new Image();
    img.onload = () => {
      if (
        img.naturalWidth <= 0 ||
        img.naturalHeight <= 0 ||
        img.naturalWidth > MAX_IMAGE_DIMENSION_PX ||
        img.naturalHeight > MAX_IMAGE_DIMENSION_PX ||
        img.naturalWidth * img.naturalHeight > MAX_IMAGE_PIXEL_AREA
      ) {
        reject(new Error('Image dimensions exceed safe bounds.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error('Could not decode screenshot image.'));
    img.src = dataUrl;
  });

const loadAttachmentImage = async (item: ResolvedManifestAttachment) => {
  try {
    return await loadBrowserImage(item.dataUrl.trim());
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Image decoding failed.';
    throw new Error(`${item.label}: ${reason}`);
  }
};

const encodeClipboardPng = (canvas: HTMLCanvasElement): string => {
  const dataUrl = canvas.toDataURL('image/png');
  const validation = validateImageDataUrl(dataUrl);
  if (!validation.ok) throw new Error(validation.error);
  return dataUrl;
};

export const prepareOriginalScreenshotForClipboard = async (
  item: ResolvedManifestAttachment,
): Promise<string> => {
  // Electron's native decoder accepts PNG and JPEG. Convert the displayed raster
  // of WebP and GIF to PNG at its original dimensions without editing the source.
  const source = item.dataUrl.trim();
  if (source.startsWith('data:image/png;') || source.startsWith('data:image/jpeg;')) {
    return source;
  }

  const image = await loadAttachmentImage(item);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.drawImage(image, 0, 0);
    return encodeClipboardPng(canvas);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Image conversion failed.';
    throw new Error(`Could not prepare original ${item.label} for the clipboard. ${reason}`);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
};

export const planContactSheetBatchesInBrowser = async (
  role: ContactSheetGroup,
  attachments: readonly ResolvedManifestAttachment[],
): Promise<ContactSheetBatchLayout[]> => {
  const measured: MeasuredManifestAttachment[] = [];

  for (const item of attachments) {
    let dimensions = dimensionCache.get(item);
    if (!dimensions) {
      const { naturalWidth, naturalHeight } = await loadAttachmentImage(item);
      dimensions = { naturalWidth, naturalHeight };
      dimensionCache.set(item, dimensions);
    }
    measured.push({ ...item, ...dimensions });
  }

  return buildContactSheetBatchLayouts(role, measured);
};

/**
 * Renders a single `ContactSheetBatchLayout` into a PNG data URL in memory using
 * an offscreen HTMLCanvasElement. Load and draw each image in the selected batch
 * in turn, independently of the cached dimensions used for planning.
 */
export const renderContactSheetBatchToDataUrl = async (
  layout: ContactSheetBatchLayout,
  attachments: readonly ResolvedManifestAttachment[],
): Promise<string> => {
  const attachmentsByLabel = new Map(attachments.map((item) => [item.label, item]));
  const canvas = document.createElement('canvas');
  canvas.width = layout.sheetWidth;
  canvas.height = layout.sheetHeight;

  try {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    // Sheet background (always dark contrast so contact sheets are uniformly legible)
    ctx.fillStyle = '#16171a';
    ctx.fillRect(0, 0, layout.sheetWidth, layout.sheetHeight);

    // Sheet top banner
    ctx.fillStyle = '#202226';
    ctx.fillRect(0, 0, layout.sheetWidth, SHEET_HEADER_HEIGHT - 12);
    ctx.fillStyle = layout.role === 'all' ? '#a1a1aa' : layout.role === 'reference' ? '#38bdf8' : '#f59e0b';
    ctx.fillRect(0, SHEET_HEADER_HEIGHT - 14, layout.sheetWidth, 3);

    // Sheet title & subtitle
    ctx.fillStyle = '#f4f4f5';
    ctx.font =
      'bold 18px "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(layout.title, SHEET_OUTER_PADDING, 18);

    ctx.fillStyle = '#a1a1aa';
    ctx.font =
      '500 13px "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(layout.subtitle, SHEET_OUTER_PADDING, 44);

    // Render each screenshot card
    for (const item of layout.items) {
      const source = attachmentsByLabel.get(item.label);
      if (!source || source.attachmentId !== item.attachmentId || source.role !== item.role || source.updateNumber !== item.updateNumber) {
        throw new Error(`Missing screenshot for ${item.label}.`);
      }
      const img = await loadAttachmentImage(source);
      const isReference = item.role === 'reference';
      const accentColor = isReference ? '#38bdf8' : '#f59e0b';
      const accentBadgeBg = isReference ? 'rgba(56, 189, 248, 0.18)' : 'rgba(245, 158, 11, 0.18)';

      // Card container
      ctx.fillStyle = '#232529';
      ctx.fillRect(item.cardX, item.cardY, item.cardWidth, item.cardHeight);

      ctx.strokeStyle = isReference
        ? 'rgba(56, 189, 248, 0.4)'
        : 'rgba(245, 158, 11, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(item.cardX, item.cardY, item.cardWidth, item.cardHeight);

      // Card header bar
      ctx.fillStyle = '#1c1d21';
      ctx.fillRect(
        item.cardX,
        item.cardY,
        item.cardWidth,
        SHEET_CARD_HEADER_HEIGHT,
      );

      // Label pill background
      const roleWord = isReference ? 'REFERENCE' : 'EVIDENCE';
      const updateTag = `Update ${String(item.updateNumber).padStart(2, '0')}`;
      const pillText = `${item.label} · ${roleWord}`;
      ctx.font =
        'bold 13px "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
      const pillWidth = Math.ceil(ctx.measureText(pillText).width) + 18;

      ctx.fillStyle = accentBadgeBg;
      ctx.fillRect(item.cardX + 12, item.cardY + 7, pillWidth, 24);
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(item.cardX + 12, item.cardY + 7, pillWidth, 24);

      ctx.fillStyle = accentColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(pillText, item.cardX + 21, item.cardY + 19);

      // Associated update number & original dimensions
      ctx.fillStyle = '#e4e4e7';
      ctx.font =
        '600 13px "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(
        `Source: ${updateTag}`,
        item.cardX + 22 + pillWidth,
        item.cardY + 19,
      );

      const dimText = `${item.naturalWidth}×${item.naturalHeight}px`;
      ctx.fillStyle = '#8f9096';
      ctx.font =
        '12px "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif';
      const dimWidth = ctx.measureText(dimText).width;
      ctx.fillText(
        dimText,
        item.cardX + item.cardWidth - dimWidth - 14,
        item.cardY + 19,
      );

      // Image stage backdrop
      ctx.fillStyle = '#111214';
      ctx.fillRect(
        item.cardX + SHEET_CARD_PADDING,
        item.cardY + SHEET_CARD_HEADER_HEIGHT + SHEET_CARD_PADDING,
        item.cardWidth - SHEET_CARD_PADDING * 2,
        item.drawHeight,
      );

      // Draw screenshot preserving exact aspect ratio
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        img,
        item.imageX,
        item.imageY,
        item.drawWidth,
        item.drawHeight,
      );
    }

    return encodeClipboardPng(canvas);
  } finally {
    // Release backing bitmap memory immediately after encoding
    canvas.width = 0;
    canvas.height = 0;
  }
};
