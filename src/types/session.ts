export interface Update {
  id: string;
  screenshot: string | null;
  note: string;
}

export interface SessionState {
  updates: Update[];
  summary: string;
}

/**
 * What the renderer sends to the main process. A screenshot data URL is only
 * included the first time an update is persisted; afterwards `screenshotStored`
 * tells main to keep the file it already wrote, which keeps autosave payloads
 * small while the user is typing.
 */
export interface SessionPayloadUpdate {
  id: string;
  note: string;
  screenshot: string | null;
  screenshotStored: boolean;
}

export interface SessionPayload {
  updates: SessionPayloadUpdate[];
  summary: string;
}

export interface SaveResult {
  ok: boolean;
  storedIds?: string[];
  error?: string;
}

export interface ClearResult {
  ok: boolean;
  error?: string;
}

/** One update sent to the AI when the user asks for a summary. */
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
