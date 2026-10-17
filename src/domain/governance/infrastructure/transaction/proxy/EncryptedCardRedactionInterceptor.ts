/**
 * EncryptedCardRedactionInterceptor
 * 
 * Strict offensive security redaction engine for browser automation,
 * checkout proxies, and transaction logs.
 * Invariant: Never allow PAN, CVV, or raw card secrets into console logs,
 * network captures, or debug screenshots.
 */

export interface NetworkDumpCapture {
  url?: string;
  method?: string;
  requestHeaders?: Record<string, string>;
  requestBody?: string;
  responseStatus?: number;
  responseHeaders?: Record<string, string>;
  responseBody?: string;
}

export interface AutomationArtifactCapture {
  scenarioName?: string;
  consoleLogs?: readonly string[];
  networkDumps?: readonly NetworkDumpCapture[];
  debugCaptions?: readonly string[];
  formFieldValues?: Record<string, string>;
  metadata?: Record<string, unknown>;
}

export class EncryptedCardRedactionInterceptor {
  // Regex pattern for matching 13-19 digit card numbers (raw or formatted with dashes/spaces)
  private static readonly PAN_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;

  // Regex pattern for CVV in raw strings or key-value structures
  private static readonly CVV_KEY_VALUE_REGEX = /(["']?(?:cvv|cvc|security_code|cid|card_code)["']?\s*[:=]\s*["']?)\d{3,4}(["']?)/gi;

  // Regex pattern for Expiration dates in key-value structures
  private static readonly EXPIRY_KEY_VALUE_REGEX = /(["']?(?:exp_month|exp_year|expMonth|expYear|expiry|expiration)["']?\s*[:=]\s*["']?)(?:\d{1,4}|\d{2}\/\d{2,4})(["']?)/gi;

  // Sensitive field names for object redaction
  private static readonly SENSITIVE_KEY_PATTERN = /^(?:pan|cvv|cvc|security_?code|cid|card_?number|cc_?num|card_?code|secret|pin)$/i;

  /**
   * Redacts sensitive cardholder details from a free-form string.
   */
  public static redactString(input: string): string {
    if (!input) return input;

    let sanitized = input;

    // 1. Redact CVV key-values
    sanitized = sanitized.replace(this.CVV_KEY_VALUE_REGEX, '$1[REDACTED_CVV]$2');

    // 2. Redact Expiry key-values
    sanitized = sanitized.replace(this.EXPIRY_KEY_VALUE_REGEX, '$1[REDACTED_EXPIRY]$2');

    // 3. Mask PAN occurrences
    sanitized = sanitized.replace(this.PAN_REGEX, (match) => {
      const cleanDigits = match.replace(/[\s-]/g, '');
      if (cleanDigits.length < 13 || cleanDigits.length > 19) {
        return match;
      }
      return this.maskPan(cleanDigits);
    });

    return sanitized;
  }

  /**
   * Masks a raw PAN preserving only the last 4 digits.
   */
  public static maskPan(pan: string): string {
    const digits = pan.replace(/\D/g, '');
    if (digits.length <= 4) {
      return '****';
    }
    const last4 = digits.slice(-4);
    const maskedLength = digits.length - 4;
    return `${'*'.repeat(maskedLength)}${last4}`;
  }

  /**
   * Redacts an array of console log lines.
   */
  public static redactConsoleLogs(logs: readonly string[]): string[] {
    return logs.map((log) => this.redactString(log));
  }

  /**
   * Redacts a network capture dump including headers and bodies.
   */
  public static redactNetworkDump(dump: NetworkDumpCapture): NetworkDumpCapture {
    const redactedHeaders = dump.requestHeaders
      ? this.redactHeaders(dump.requestHeaders)
      : undefined;

    const redactedResponseHeaders = dump.responseHeaders
      ? this.redactHeaders(dump.responseHeaders)
      : undefined;

    const redactedRequestBody = dump.requestBody
      ? this.redactString(dump.requestBody)
      : undefined;

    const redactedResponseBody = dump.responseBody
      ? this.redactString(dump.responseBody)
      : undefined;

    return {
      ...dump,
      ...(dump.url ? { url: this.redactString(dump.url) } : {}),
      ...(redactedHeaders ? { requestHeaders: redactedHeaders } : {}),
      ...(redactedRequestBody ? { requestBody: redactedRequestBody } : {}),
      ...(redactedResponseHeaders ? { responseHeaders: redactedResponseHeaders } : {}),
      ...(redactedResponseBody ? { responseBody: redactedResponseBody } : {}),
    };
  }

  /**
   * Redacts automation artifacts (logs, network captures, captions, form fields, and metadata).
   */
  public static redactAutomationArtifact(artifact: AutomationArtifactCapture): AutomationArtifactCapture {
    return {
      scenarioName: artifact.scenarioName,
      consoleLogs: artifact.consoleLogs ? this.redactConsoleLogs(artifact.consoleLogs) : undefined,
      networkDumps: artifact.networkDumps ? artifact.networkDumps.map((dump) => this.redactNetworkDump(dump)) : undefined,
      debugCaptions: artifact.debugCaptions ? artifact.debugCaptions.map((cap) => this.redactString(cap)) : undefined,
      formFieldValues: artifact.formFieldValues ? this.redactObjectRecord(artifact.formFieldValues) : undefined,
      metadata: artifact.metadata ? this.redactUnknown(artifact.metadata) as Record<string, unknown> : undefined,
    };
  }

  /**
   * Deeply redacts arbitrary objects and arrays.
   */
  public static redactUnknown(value: unknown): unknown {
    if (value === null || value === undefined) {
      return value;
    }

    if (typeof value === 'string') {
      return this.redactString(value);
    }

    if (typeof value === 'number' || typeof value === 'boolean') {
      return value;
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.redactUnknown(item));
    }

    if (typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      const result: Record<string, unknown> = {};

      for (const [key, val] of Object.entries(obj)) {
        if (this.SENSITIVE_KEY_PATTERN.test(key)) {
          if (typeof val === 'string') {
            if (/^(?:pan|card_?number|cc_?num)$/i.test(key)) {
              result[key] = this.maskPan(val);
            } else {
              result[key] = '[REDACTED]';
            }
          } else {
            result[key] = '[REDACTED]';
          }
        } else {
          result[key] = this.redactUnknown(val);
        }
      }

      return result;
    }

    return value;
  }

  private static redactHeaders(headers: Record<string, string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [key, val] of Object.entries(headers)) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.includes('auth') ||
        lowerKey.includes('cookie') ||
        lowerKey.includes('card') ||
        lowerKey.includes('secret') ||
        lowerKey.includes('key')
      ) {
        result[key] = '[REDACTED_HEADER]';
      } else {
        result[key] = this.redactString(val);
      }
    }
    return result;
  }

  private static redactObjectRecord(fields: Record<string, string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [key, val] of Object.entries(fields)) {
      if (this.SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = /^(?:pan|card_?number|cc_?num)$/i.test(key)
          ? this.maskPan(val)
          : '[REDACTED]';
      } else {
        result[key] = this.redactString(val);
      }
    }
    return result;
  }
}
