import type { SummaryRequest } from '../types/session';

const MAX_UPDATES = 100;
const MAX_NOTE_LENGTH = 5_000;
const MAX_SCREENSHOT_LENGTH = 6_000_000;
const MAX_TOTAL_LENGTH = 25_000_000;

/**
 * Validates a summary request before any of it reaches the AI provider. Caps keep a
 * malformed or oversized payload from being forwarded to the API.
 */
export const isValidSummaryRequest = (value: unknown): value is SummaryRequest => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Record<string, unknown>;
  if (!Array.isArray(candidate.updates)) return false;
  if (candidate.updates.length > MAX_UPDATES) return false;

  let total = 0;

  for (const entry of candidate.updates) {
    if (typeof entry !== 'object' || entry === null) return false;

    const update = entry as Record<string, unknown>;
    if (typeof update.id !== 'string' || update.id.length === 0 || update.id.length > 100) {
      return false;
    }
    if (typeof update.note !== 'string' || update.note.length > MAX_NOTE_LENGTH) return false;

    if (update.screenshot !== null) {
      if (typeof update.screenshot !== 'string') return false;
      if (update.screenshot.length > MAX_SCREENSHOT_LENGTH) return false;
      total += update.screenshot.length;
    }

    total += update.note.length;
    if (total > MAX_TOTAL_LENGTH) return false;
  }

  return true;
};
