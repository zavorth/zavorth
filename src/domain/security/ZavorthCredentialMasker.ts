import * as crypto from 'node:crypto';
import { redactSecretText } from './SecretRedactionService.js';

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

    // 2. Mask the secret formats the central redaction service owns. The
    //    marker receives the matched secret, registers it in the vault and
    //    returns its placeholder, so the formats live in one place while
    //    this surface keeps deciding what to do with a secret it finds.
    result = redactSecretText(result, (matched) => {
      // A vault placeholder is a reference, not a secret: masking it again
      // would register the reference and lose the secret behind it.
      if (matched.startsWith('<zv-vault:')) {
        return matched;
      }
      const placeholder = this.registerSecret(matched, 'detected-credential');
      const idMatch = placeholder.match(/<zv-vault:(.*)>/);
      if (idMatch && idMatch[1]) {
        tokensFound.push(idMatch[1]);
      }
      return placeholder;
    });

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
  maskObject<T>(input: T): T;
  maskObject(input: unknown): unknown {
    if (!input || typeof input !== 'object') {
      if (typeof input === 'string') {
        return this.mask(input).maskedText;
      }
      return input;
    }

    if (Array.isArray(input)) {
      return input.map((item) => this.maskObject(item));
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
