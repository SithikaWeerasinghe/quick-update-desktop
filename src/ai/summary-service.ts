import { composeSummary } from './agent-rules';
import { ProviderError } from './types';
import type { PreparedUpdate, SummaryItem, SummaryProvider } from './types';
import type { SummaryRequestUpdate, SummaryResult } from '../types/session';

/** An update counts as feedback when it carries a note or a screenshot. */
const isMeaningful = (update: SummaryRequestUpdate): boolean =>
  update.note.trim().length > 0 || update.screenshot !== null;

export const prepareUpdates = (updates: SummaryRequestUpdate[]): PreparedUpdate[] =>
  updates
    .map((update, index) => ({ update, displayNumber: index + 1 }))
    .filter(({ update }) => isMeaningful(update))
    .map(({ update, displayNumber }) => ({
      id: update.id,
      label: `U${displayNumber}`,
      displayNumber,
      note: update.note,
      screenshot: update.screenshot,
    }));

const findMissingLabels = (prepared: PreparedUpdate[], items: SummaryItem[]): string[] => {
  const covered = new Set<string>();
  for (const item of items) {
    for (const label of item.sourceUpdateIds) covered.add(label);
  }
  return prepared.map((update) => update.label).filter((label) => !covered.has(label));
};

const describeMissing = (prepared: PreparedUpdate[], missing: string[]): string =>
  missing
    .map((label) => prepared.find((update) => update.label === label)?.displayNumber)
    .filter((number): number is number => typeof number === 'number')
    .map((number) => `Update ${String(number).padStart(2, '0')}`)
    .join(', ');

/**
 * Generates the Meeting Summary. Every meaningful update must be accounted for:
 * one corrective retry is attempted, and if the model still drops an update the
 * caller is told rather than being shown a quietly incomplete summary.
 */
export const generateSummary = async (
  updates: SummaryRequestUpdate[],
  provider: SummaryProvider,
): Promise<SummaryResult> => {
  const prepared = prepareUpdates(updates);

  if (prepared.length === 0) {
    return { ok: false, error: 'Add an update first.' };
  }

  try {
    let items = await provider.generate({ updates: prepared });
    let missing = findMissingLabels(prepared, items);

    if (missing.length > 0) {
      items = await provider.generate({ updates: prepared, missingLabels: missing });
      missing = findMissingLabels(prepared, items);
    }

    if (missing.length > 0) {
      return {
        ok: false,
        error: `The summary could not reliably include ${describeMissing(prepared, missing)}. Nothing was changed.`,
      };
    }

    if (items.length === 0) {
      return { ok: false, error: 'Claude returned an empty summary. Try again.' };
    }

    return { ok: true, summary: composeSummary(items) };
  } catch (error) {
    if (error instanceof ProviderError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: 'Summary generation failed unexpectedly.' };
  }
};
