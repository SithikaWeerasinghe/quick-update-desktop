export type ScreenshotRole = 'evidence' | 'reference';

export type PromptTemplate = 'developer' | 'qa' | 'general';

export type WorkspaceView = 'capture' | 'prompt';

export interface ScreenshotAttachment {
  id: string;
  role: ScreenshotRole;
  dataUrl: string;
  createdAt: string;
}

export interface ReferenceLink {
  id: string;
  url: string;
  label?: string;
}

export interface Update {
  id: string;
  createdAt: string;
  note: string;
  evidenceScreenshots: ScreenshotAttachment[];
  referenceScreenshots: ScreenshotAttachment[];
  referenceUrls: ReferenceLink[];
  /**
   * First available screenshot (`evidenceScreenshots[0]?.dataUrl ?? referenceScreenshots[0]?.dataUrl ?? null`)
   * maintained for backward compatibility with older session payloads.
   */
  screenshot: string | null;
}

export interface PromptAttachmentManifestEntry {
  /** Stable internal attachment ID. */
  attachmentId: string;
  /** Stable source update ID. */
  updateId: string;
  /** 1-based sequential update number in the generated prompt snapshot. */
  updateNumber: number;
  /** Screenshot role ('evidence' | 'reference'). */
  role: ScreenshotRole;
  /** Deterministic human-readable label (e.g. 'E01', 'R01'). */
  label: string;
}

export interface SessionState {
  updates: Update[];
  /** Preserved as legacy data when loading or saving older v1/v2 sessions. */
  summary: string;
  /** Locally generated (or user-edited) AI prompt text. */
  generatedPrompt?: string;
  /** Selected prompt template ('developer' | 'qa' | 'general'). Defaults to 'developer'. */
  selectedTemplate?: PromptTemplate;
  /** Deterministic fingerprint of the updates snapshot used when the prompt was last generated. */
  promptSnapshotHash?: string;
  /** Deterministic attachment manifest associated with the last generated prompt snapshot. */
  attachmentManifest?: PromptAttachmentManifestEntry[];
}

export interface SessionPayloadScreenshot {
  id: string;
  role: ScreenshotRole;
  /** Omitted (`null`) when `stored` is true so autosaves do not re-send unchanged images. */
  dataUrl: string | null;
  stored: boolean;
  createdAt: string;
}

/**
 * What the renderer sends to the main process. A screenshot data URL is only
 * included the first time an attachment is persisted; afterwards `stored: true`
 * tells main to keep the file it already wrote, which keeps autosave payloads
 * small while the user is typing.
 *
 * Legacy single-screenshot payload fields (`screenshot` / `screenshotStored`)
 * remain optional so older payload shapes continue to validate and migrate cleanly.
 */
export interface SessionPayloadUpdate {
  id: string;
  createdAt?: string;
  note: string;
  evidenceScreenshots?: SessionPayloadScreenshot[];
  referenceScreenshots?: SessionPayloadScreenshot[];
  referenceUrls?: ReferenceLink[];
  /** Legacy v1 single-screenshot payload field. */
  screenshot?: string | null;
  /** Legacy v1 single-screenshot stored flag. */
  screenshotStored?: boolean;
}

export interface SessionPayload {
  updates: SessionPayloadUpdate[];
  /** Preserved legacy summary data. */
  summary?: string;
  /** Locally generated or edited prompt text. */
  generatedPrompt?: string;
  /** Selected prompt template ('developer' | 'qa' | 'general'). */
  selectedTemplate?: PromptTemplate;
  /** Snapshot fingerprint of the updates when the prompt was generated. */
  promptSnapshotHash?: string;
  /** Attachment manifest corresponding to the generated prompt snapshot. */
  attachmentManifest?: PromptAttachmentManifestEntry[];
}

export interface SaveResult {
  ok: boolean;
  /** IDs of screenshot attachments (and legacy update IDs) confirmed stored on disk. */
  storedIds?: string[];
  error?: string;
}

export interface ClearResult {
  ok: boolean;
  error?: string;
}

/** Legacy types retained only for inactive src/ai modules until final cleanup stage. */
export interface SummaryRequestUpdate {
  id: string;
  note: string;
  screenshot: string | null;
}

export interface SummaryRequest {
  updates: SummaryRequestUpdate[];
}

export interface SummaryResult {
  ok: boolean;
  summary?: string;
  error?: string;
}
