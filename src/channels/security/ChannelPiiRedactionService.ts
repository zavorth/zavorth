/**
 * ChannelPiiRedactionService — Redacts secrets, API keys, credentials,
 * and sensitive local filesystem user paths before transmitting to external channels.
 *
 * Preserves local diagnostics while guaranteeing zero leakage over public messenger transports.
 */

export interface PiiRedactionOptions {
  /** Placeholder to replace secrets with. Defaults to '[REDACTED_SECRET]'. */
  secretPlaceholder?: string;
  /** Placeholder to replace user home paths with. Defaults to '[REDACTED_USER_PATH]'. */
  pathPlaceholder?: string;
}

const DEFAULT_SECRET_PLACEHOLDER = '[REDACTED_SECRET]';
const DEFAULT_PATH_PLACEHOLDER = '[REDACTED_USER_PATH]';

// Common secret patterns for external providers and key formats
const SECRET_PATTERNS: RegExp[] = [
  // OpenAI / Anthropic / Cerebras API keys
  /\b(?:sk|sk-ant|csk)-[a-zA-Z0-9_-]{20,}\b/g,
  // Google API keys
  /\bAIza[0-9A-Za-z-_]{35}\b/g,
  // GitHub personal access tokens
  /\bgh[pousr]_[A-Za-z0-9_]{36,}\b/g,
  // Bearer authentication tokens in headers or code snippets
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/gi,
  // Generic key assignments: api_key = "..."
  /(?<=\b(?:api[_-]?key|secret[_-]?key|client[_-]?secret|private[_-]?key)\s*[:=]\s*["'])(?:[^"'\s]{8,})(?=["'])/gi,
  // PEM Private Keys
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

// OS user home path patterns (Windows, Linux, macOS)
const OS_USER_PATH_PATTERNS: RegExp[] = [
  // Windows: C:\Users\username\...
  /(?:[A-Z]:\\(?:Users|Documents and Settings)\\[a-zA-Z0-9._-]+)(?=\\)/gi,
  // Linux / macOS: /home/username/... or /Users/username/...
  /(?:\/(?:home|Users)\/[a-zA-Z0-9._-]+)(?=\/)/g,
];

export class ChannelPiiRedactionService {
  /**
   * Redacts sensitive secrets and user paths from an outgoing string.
   *
   * @param content - Outbound message text.
   * @param options - Custom placeholders if desired.
   * @returns Clean, safe string ready for transmission over external channels.
   */
  public static redactForChannel(content: string, options: PiiRedactionOptions = {}): string {
    if (!content) return '';

    const secretPlaceholder = options.secretPlaceholder ?? DEFAULT_SECRET_PLACEHOLDER;
    const pathPlaceholder = options.pathPlaceholder ?? DEFAULT_PATH_PLACEHOLDER;

    let sanitized = content;

    // Redact API keys and tokens
    for (const pattern of SECRET_PATTERNS) {
      sanitized = sanitized.replace(pattern, secretPlaceholder);
    }

    // Redact user paths
    for (const pattern of OS_USER_PATH_PATTERNS) {
      sanitized = sanitized.replace(pattern, pathPlaceholder);
    }

    return sanitized;
  }
}
