import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { resolveZavorthDataDir } from '../../../../shared/config/index.js';

const ANSI_ESCAPE_PATTERN = /\u001b\[[0-9;]*[a-zA-Z]/g;
const SECRET_PATTERNS: readonly RegExp[] = [
  /(?<![a-zA-Z0-9])Bearer\s+[a-zA-Z0-9_\-.~%+]{8,}(?![a-zA-Z0-9])/gi,
  /(?<![a-zA-Z0-9])sk-[a-zA-Z0-9]{20,}(?![a-zA-Z0-9])/g,
  /(?<![a-zA-Z0-9])gh[pous]_[a-zA-Z0-9]{20,}(?![a-zA-Z0-9])/g,
  /(?<![a-zA-Z0-9])AKIA[A-Z0-9]{16}(?![a-zA-Z0-9])/g,
  /(?<![a-zA-Z0-9])xox[baprs]-[0-9]{8,}-[a-zA-Z0-9-]{16,}(?![a-zA-Z0-9])/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

export interface TruncatedToolOutputResult {
  readonly content: string;
  readonly truncated: boolean;
  readonly originalBytes: number;
  readonly spillPath?: string;
}

export function sanitizeSpillText(raw: string): string {
  let cleaned = raw.replace(ANSI_ESCAPE_PATTERN, '');
  for (const pattern of SECRET_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[REDACTED_SECRET]');
  }
  return cleaned;
}

/**
 * Truncates oversized tool outputs using a 40% head / 60% tail window and
 * persists the full sanitized output to `<ZAVORTH_HOME>/data/runtime/spills/`
 * with owner-only file permissions (`0o600` on POSIX) and TTL cleanup.
 */
export function truncateAndSpillToolOutput(
  rawOutput: string,
  options: {
    readonly maxBytes?: number;
    readonly spillDir?: string;
    readonly ttlMs?: number;
  } = {},
): TruncatedToolOutputResult {
  const maxBytes = options.maxBytes ?? 32_000;
  const sanitized = sanitizeSpillText(rawOutput);
  const originalBytes = Buffer.byteLength(sanitized, 'utf8');

  if (originalBytes <= maxBytes) {
    return {
      content: sanitized,
      truncated: false,
      originalBytes,
    };
  }

  const spillDir = options.spillDir ?? resolveZavorthDataDir(process.cwd(), 'runtime', 'spills');
  fs.mkdirSync(spillDir, { recursive: true, mode: 0o700 });
  cleanupExpiredSpills(spillDir, options.ttlMs ?? 24 * 60 * 60 * 1000);

  const spillPath = path.join(spillDir, `spill-${Date.now()}-${randomUUID().slice(0, 8)}.log`);
  fs.writeFileSync(spillPath, sanitized, { encoding: 'utf8', mode: 0o600 });

  const headChars = Math.floor(maxBytes * 0.4);
  const tailChars = Math.floor(maxBytes * 0.6);
  const head = sanitized.slice(0, headChars);
  const tail = sanitized.slice(sanitized.length - tailChars);
  const notice = `\n\n...[truncated ${originalBytes - maxBytes} bytes; full sanitized output saved to stdout_spill_path: ${spillPath}]...\n\n`;

  return {
    content: `${head}${notice}${tail}`,
    truncated: true,
    originalBytes,
    spillPath,
  };
}

export function cleanupExpiredSpills(spillDir: string, ttlMs: number): number {
  if (!fs.existsSync(spillDir)) {
    return 0;
  }
  const cutoff = Date.now() - ttlMs;
  let removed = 0;
  for (const entry of fs.readdirSync(spillDir)) {
    if (!entry.startsWith('spill-') || !entry.endsWith('.log')) continue;
    const full = path.join(spillDir, entry);
    try {
      const stat = fs.statSync(full);
      if (stat.mtimeMs < cutoff) {
        fs.unlinkSync(full);
        removed += 1;
      }
    } catch {
      // Ignore concurrent cleanup races; the next sweep retries.
      continue;
    }
  }
  return removed;
}
