/** One update as handed to the AI provider. Screenshots are data URLs already held in memory. */
export interface PreparedUpdate {
  /** Stable id of the source update in the session. */
  id: string;
  /** Short label the model refers to in its answer, e.g. "U3". */
  label: string;
  /** The card number shown in the UI, so error messages match what the user sees. */
  displayNumber: number;
  note: string;
  screenshot: string | null;
}

/** One requirement produced by the model. */
export interface SummaryItem {
  /** Labels ("U1", "U4") of every update this item accounts for. */
  sourceUpdateIds: string[];
  title: string;
  requirement: string;
  needsClarification: boolean;
}

export interface ProviderRequest {
  updates: PreparedUpdate[];
  /** Labels the previous attempt failed to cover, used to correct a retry. */
  missingLabels?: string[];
}

export interface SummaryProvider {
  /** Resolves with the model's items, or throws a ProviderError. */
  generate: (request: ProviderRequest) => Promise<SummaryItem[]>;
  /** False when no API key is configured, so the UI can say so without a round trip. */
  isConfigured: () => boolean;
}

export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderError';
  }
}
