import Anthropic from '@anthropic-ai/sdk';
import {
  SUMMARY_TOOL,
  SUMMARY_TOOL_NAME,
  SYSTEM_PROMPT,
  buildRetryInstruction,
} from './summary-prompt';
import { ProviderError } from './types';
import type { PreparedUpdate, ProviderRequest, SummaryItem, SummaryProvider } from './types';

const MODEL = 'claude-opus-5';
const MAX_TOKENS = 16_000;

/** Anthropic accepts larger images, but a screenshot beyond this is not worth the upload. */
const MAX_IMAGE_BYTES = 4_500_000;
const MAX_IMAGES = 20;

const DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/;

type MediaType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

const parseDataUrl = (value: string): { mediaType: MediaType; data: string } | null => {
  const match = DATA_URL_PATTERN.exec(value);
  if (!match) return null;

  // base64 expands roughly 4 characters per 3 bytes.
  if ((match[2].length * 3) / 4 > MAX_IMAGE_BYTES) return null;

  return { mediaType: match[1] as MediaType, data: match[2] };
};

const describeUpdate = (update: PreparedUpdate): string => {
  const note = update.note.trim();
  const noteLine = note.length > 0 ? `Note: ${note}` : 'Note: (none provided)';
  const shotLine = update.screenshot ? 'A screenshot for this update follows.' : 'No screenshot.';
  return `[${update.label}] Update ${String(update.displayNumber).padStart(2, '0')}\n${noteLine}\n${shotLine}`;
};

const buildContent = (request: ProviderRequest): Anthropic.ContentBlockParam[] => {
  const blocks: Anthropic.ContentBlockParam[] = [
    {
      type: 'text',
      text: 'These are the feedback updates captured during the meeting, in order. Convert them into one complete set of meeting requirements.',
    },
  ];

  let imagesUsed = 0;

  for (const update of request.updates) {
    blocks.push({ type: 'text', text: describeUpdate(update) });

    if (!update.screenshot || imagesUsed >= MAX_IMAGES) continue;

    const parsed = parseDataUrl(update.screenshot);
    if (!parsed) continue;

    blocks.push({
      type: 'image',
      source: { type: 'base64', media_type: parsed.mediaType, data: parsed.data },
    });
    imagesUsed += 1;
  }

  const labels = request.updates.map((update) => update.label).join(', ');
  blocks.push({
    type: 'text',
    text: `Every one of these labels must be accounted for: ${labels}. Call ${SUMMARY_TOOL_NAME} with the result.`,
  });

  if (request.missingLabels && request.missingLabels.length > 0) {
    blocks.push({ type: 'text', text: buildRetryInstruction(request.missingLabels) });
  }

  return blocks;
};

const isSummaryItem = (value: unknown): value is SummaryItem => {
  if (typeof value !== 'object' || value === null) return false;

  const item = value as Record<string, unknown>;
  return (
    Array.isArray(item.sourceUpdateIds) &&
    item.sourceUpdateIds.every((id) => typeof id === 'string') &&
    typeof item.title === 'string' &&
    typeof item.requirement === 'string' &&
    typeof item.needsClarification === 'boolean'
  );
};

const toFriendlyError = (error: unknown): ProviderError => {
  if (error instanceof Anthropic.AuthenticationError) {
    return new ProviderError('Claude rejected the API key. Check ANTHROPIC_API_KEY.');
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new ProviderError('Claude is rate limited right now. Try again in a moment.');
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new ProviderError('Could not reach Claude. Check your internet connection.');
  }
  if (error instanceof Anthropic.APIError) {
    return new ProviderError(`Claude API error (${error.status ?? 'unknown'}).`);
  }
  return new ProviderError('Summary generation failed unexpectedly.');
};

/**
 * Reads the key at call time so a key exported after launch is picked up. The key
 * never leaves this module: it is not logged, persisted, or sent to the renderer.
 */
export const createAnthropicProvider = (
  readApiKey: () => string | undefined,
): SummaryProvider => ({
  isConfigured: () => Boolean(readApiKey()),

  generate: async (request: ProviderRequest): Promise<SummaryItem[]> => {
    const apiKey = readApiKey();
    if (!apiKey) {
      throw new ProviderError('Claude API key is not configured.');
    }

    const client = new Anthropic({ apiKey });

    let response: Anthropic.Message;
    try {
      response = await client.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: SYSTEM_PROMPT,
        tools: [SUMMARY_TOOL],
        messages: [{ role: 'user', content: buildContent(request) }],
      });
    } catch (error) {
      throw toFriendlyError(error);
    }

    if (response.stop_reason === 'refusal') {
      throw new ProviderError('Claude declined to summarise these notes.');
    }

    const toolUse = response.content.find(
      (block): block is Anthropic.ToolUseBlock =>
        block.type === 'tool_use' && block.name === SUMMARY_TOOL_NAME,
    );

    if (!toolUse) {
      throw new ProviderError('Claude did not return a usable summary. Try again.');
    }

    const input = toolUse.input as { items?: unknown };
    if (!Array.isArray(input.items) || !input.items.every(isSummaryItem)) {
      throw new ProviderError('Claude returned an unreadable summary. Try again.');
    }

    return input.items;
  },
});
