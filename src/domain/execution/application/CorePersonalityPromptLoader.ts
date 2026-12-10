import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../logger.js';

export interface CorePersonalityPromptOptions {
  readonly projectRoot?: string | undefined;
  readonly maxCharsPerFile?: number | undefined;
}

const DEFAULT_MAX_CHARS_PER_FILE = 4_000;

function readFirstExistingFile(candidates: readonly string[], maxChars: number): string | null {
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
      const raw = fs.readFileSync(candidate, 'utf8').trim();
      if (!raw) continue;
      return raw.length > maxChars ? `${raw.slice(0, maxChars)}\n...[truncated]` : raw;
    } catch (error) { logger.debug('Skip unreadable candidate path', error); }
  }
  return null;
}

/**
 * Loads the active workspace's canonical `IDENTITY.md` and `SOUL.md` persona files
 * (preferring `.zavorth/profile/` over repository root) so the runtime LLM actually
 * speaks with Zavorth's configured character, candor, and anti-sycophancy posture.
 */
export function loadCorePersonalityPrompt(options: CorePersonalityPromptOptions = {}): string {
  const root = options.projectRoot ? path.resolve(options.projectRoot) : process.cwd();
  const maxChars = Math.max(512, options.maxCharsPerFile ?? DEFAULT_MAX_CHARS_PER_FILE);

  const identityText = readFirstExistingFile(
    [
      path.join(root, '.zavorth', 'profile', 'identity.md'),
      path.join(root, '.zavorth', 'profile', 'IDENTITY.md'),
      path.join(root, 'IDENTITY.md'),
    ],
    maxChars,
  );

  const soulText = readFirstExistingFile(
    [
      path.join(root, '.zavorth', 'profile', 'soul.md'),
      path.join(root, '.zavorth', 'profile', 'SOUL.md'),
      path.join(root, 'SOUL.md'),
    ],
    maxChars,
  );

  const blocks: string[] = [];
  if (identityText) {
    blocks.push(`<zavorth_identity>\n${identityText}\n</zavorth_identity>`);
  }
  if (soulText) {
    blocks.push(`<zavorth_soul>\n${soulText}\n</zavorth_soul>`);
  }
  return blocks.join('\n\n');
}
