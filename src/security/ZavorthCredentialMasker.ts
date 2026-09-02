import * as crypto from 'node:crypto';

export interface ZavorthVaultToken {
  id: string;
  placeholder: string;
  label?: string;
  createdAt: number;
}

export interface ZavorthCredentialMaskResult {
  maskedText: string;
  tokensFound: number;
  vaultTokenIds: string[];
}

/**
 * Enterprise Zero-Leak Credential Masker for Zavorth.
 * Intercepts user inputs, tool arguments, and system prompts to replace sensitive
 * secrets (API keys, passwords, bearer tokens, private keys) with ephemeral vault tokens.
 * Secrets are decrypted/rehydrated strictly at the local physical tool execution boundary.
 */
export class ZavorthCredentialMasker {
  private readonly secretVault = new Map<string, string>();
  private readonly reverseLookup = new Map<string, string>();
  private readonly tokenMetadata = new Map<string, ZavorthVaultToken>();

  private static readonly SECRET_PATTERNS: RegExp[] = [
    // OpenAI / Anthropic / Gemini / Generic API Keys
    /(?:sk-[a-zA-Z0-9_\-]{20,})/g,
    /(?:AIzaSy[a-zA-Z0-9_\-]{33})/g,
    /(?:ghp_[a-zA-Z0-9]{36})/g,
    /(?:github_pat_[a-zA-Z0-9_\-]{50,})/g,
    /(?:xox[baprs]-[0-9a-zA-Z\-]{10,})/g,
    /(?:Bearer\s+[a-zA-Z0-9\-\._~\+\/]+=*)/gi,
    // Private keys
    /-----BEGIN [A-Z ]+PRIVATE KEY-----[a-zA-Z0-9\s\+\/=\r\n]+-----END [A-Z ]+PRIVATE KEY-----/g,
    // Key/Password assignments: (password|apiKey|secret|token)\s*[:=]\s*["']?([^"' \s\n]+)["']?
    /(?:password|passwd|api_key|apikey|secret_key|access_token|refresh_token|private_key)\s*[:=]\s*["']?([^\s"'`]{8,})["']?/gi,
  ];

  /**
   * Registers a known secret into the vault and returns its placeholder.
   */
  registerSecret(secret: string, label = 'secret'): string {
    const trimmed = secret.trim();
    if (!trimmed || trimmed.length < 4) {
      return secret;
    }

    const existingId = this.reverseLookup.get(trimmed);
    if (existingId) {
      return this.tokenMetadata.get(existingId)?.placeholder ?? `<zv-vault:${existingId}>`;
    }

    const tokenId = `sec_${crypto.randomBytes(6).toString('hex')}`;
    const placeholder = `<zv-vault:${tokenId}>`;

    this.secretVault.set(tokenId, trimmed);
    this.reverseLookup.set(trimmed, tokenId);
    this.tokenMetadata.set(tokenId, {
      id: tokenId,
      placeholder,
      label,
      createdAt: Date.now(),
    });

    return placeholder;
  }

  /**
   * Scans text for sensitive patterns and masks them with vault placeholders.
   */
  mask(text: string): ZavorthCredentialMaskResult {
    if (!text || typeof text !== 'string') {
      return { maskedText: text, tokensFound: 0, vaultTokenIds: [] };
    }

    let result = text;
    const tokensFound: string[] = [];

    // 1. Replace pre-registered secrets
    const entries = Array.from(this.secretVault.entries());
    for (const [tokenId, secretValue] of entries) {
      if (result.includes(secretValue)) {
        const placeholder = this.tokenMetadata.get(tokenId)?.placeholder ?? `<zv-vault:${tokenId}>`;
        result = result.split(secretValue).join(placeholder);
        tokensFound.push(tokenId);
      }
    }

    // 2. Scan and mask regex secret patterns
    for (const pattern of ZavorthCredentialMasker.SECRET_PATTERNS) {
      pattern.lastIndex = 0;
      result = result.replace(pattern, (match: string, ...rest: unknown[]) => {
        const potentialCapture = typeof rest[0] === 'string' ? rest[0] : undefined;
        const rawSecret = potentialCapture || match;
        // Don't mask if it's already a vault placeholder
        if (typeof rawSecret === 'string' && rawSecret.startsWith('<zv-vault:')) {
          return match;
        }

        const placeholder = this.registerSecret(rawSecret, 'detected-credential');
        const idMatch = placeholder.match(/<zv-vault:(.*)>/);
        if (idMatch && idMatch[1]) {
          tokensFound.push(idMatch[1]);
        }

        return potentialCapture ? match.replace(potentialCapture, placeholder) : placeholder;
      });
    }

    const uniqueTokens: string[] = [];
    for (const tok of tokensFound) {
      if (!uniqueTokens.includes(tok)) {
        uniqueTokens.push(tok);
      }
    }

    return {
      maskedText: result,
      tokensFound: tokensFound.length,
      vaultTokenIds: uniqueTokens,
    };
  }

  /**
   * Rehydrates vault tokens back to raw secrets strictly at physical tool execution time.
   */
  unmask(text: string): string {
    if (!text || typeof text !== 'string' || !text.includes('<zv-vault:')) {
      return text;
    }

    let unmasked = text;
    const entries = Array.from(this.secretVault.entries());
    for (const [tokenId, secretValue] of entries) {
      const placeholder = this.tokenMetadata.get(tokenId)?.placeholder ?? `<zv-vault:${tokenId}>`;
      unmasked = unmasked.split(placeholder).join(secretValue);
    }

    return unmasked;
  }

  /**
   * Recursively masks objects or arrays.
   */
  maskObject<T>(input: T): T {
    if (!input || typeof input !== 'object') {
      if (typeof input === 'string') {
        return this.mask(input).maskedText as unknown as T;
      }
      return input;
    }

    if (Array.isArray(input)) {
      return input.map((item) => this.maskObject(item)) as unknown as T;
    }

    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (typeof value === 'string') {
        output[key] = this.mask(value).maskedText;
      } else if (typeof value === 'object' && value !== null) {
        output[key] = this.maskObject(value);
      } else {
        output[key] = value;
      }
    }

    return output as T;
  }

  /**
   * Clears the current session vault.
   */
  clear(): void {
    this.secretVault.clear();
    this.reverseLookup.clear();
    this.tokenMetadata.clear();
  }
}
