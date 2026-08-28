import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const ENV_VAR = 'ANTHROPIC_API_KEY';

const unquote = (value: string): string => {
  const trimmed = value.trim();
  const quoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"));
  return quoted ? trimmed.slice(1, -1) : trimmed;
};

/**
 * Development convenience: read the key from a .env at the project root when it is
 * not already exported. Only ever consulted in development, and never for a
 * packaged build. Deliberately minimal so no dotenv dependency is required.
 */
const readFromDotEnv = (): string | undefined => {
  if (app.isPackaged) return undefined;

  let raw: string;
  try {
    raw = fs.readFileSync(path.join(process.cwd(), '.env'), 'utf8');
  } catch {
    return undefined;
  }

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;

    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    if (trimmed.slice(0, separator).trim() !== ENV_VAR) continue;

    const value = unquote(trimmed.slice(separator + 1));
    return value.length > 0 ? value : undefined;
  }

  return undefined;
};

/**
 * Resolves the Anthropic key. The value is returned to the AI provider only and is
 * never logged, persisted in the session, or exposed through the preload bridge.
 */
export const readAnthropicApiKey = (): string | undefined => {
  const fromEnvironment = process.env[ENV_VAR]?.trim();
  if (fromEnvironment) return fromEnvironment;
  return readFromDotEnv();
};
