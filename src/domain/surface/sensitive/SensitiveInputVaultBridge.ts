import crypto from 'node:crypto';
import type { ExternalAgentSecretRef, UserCredentialVaultService } from '../../../vault/UserCredentialVaultService.js';

export interface ProtectedSensitiveInput {
  fieldId: string;
  maskedToken: string;
  secretRef: ExternalAgentSecretRef;
  domain: string;
}

export interface SensitiveInputSubmission {
  fieldId: string;
  value: string;
  domain?: string;
  label?: string;
}

/**
 * Bridges sensitive form input blocks directly to the encrypted vault.
 * Guarantees zero leakage: raw plain-text secret strings are immediately encrypted,
 * scrubbed from returned descriptors, and represented solely by ExternalAgentSecretRef
 * and masked synthetic tokens in memory and chat streams.
 */
export class SensitiveInputVaultBridge {
  public static protectSubmission(
    submission: SensitiveInputSubmission,
    vault: UserCredentialVaultService,
  ): ProtectedSensitiveInput {
    const rawValue = String(submission.value || '').trim();
    if (!rawValue) {
      throw new Error(`Sensitive input for field "${submission.fieldId}" cannot be empty.`);
    }

    const domain = submission.domain || 'surface.local';
    const secretRef = vault.store({
      domain,
      kind: 'api_key',
      key: rawValue,
      title: submission.label || `Sensitive input: ${submission.fieldId}`,
      requiresDoubleConfirmation: true,
    });

    const maskedToken = `[SECRET_REF:${secretRef.id}]`;

    return {
      fieldId: submission.fieldId,
      maskedToken,
      secretRef,
      domain,
    };
  }

  public static redactString(input: string, secretValue: string): string {
    if (!input || !secretValue) return input;
    return input.replaceAll(secretValue, '[REDACTED_SECRET]');
  }
}
