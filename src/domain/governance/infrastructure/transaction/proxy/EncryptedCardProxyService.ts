import { createHash, randomUUID } from 'node:crypto';
import {
  UserCredentialVaultService,
  type CardCredentialItem,
  type ExternalAgentSecretRef,
} from '../../../../domain/security/vault/UserCredentialVaultService.js';
import {
  EncryptedCardRedactionInterceptor,
  type AutomationArtifactCapture,
  type NetworkDumpCapture,
} from './EncryptedCardRedactionInterceptor.js';

export interface EncryptedCardProxyExecutionInput<TResult = unknown> {
  readonly secretRefId: string;
  readonly domain: string;
  readonly doubleConfirmationConfirmed?: boolean;
  readonly actorId?: string;
  readonly runAutomation: (card: Readonly<CardCredentialItem>) => Promise<TResult>;
  readonly consoleLogs?: readonly string[];
  readonly networkDumps?: readonly NetworkDumpCapture[];
}

export interface EncryptedCardProxyExecutionResult<TResult = unknown> {
  readonly success: boolean;
  readonly result?: TResult;
  readonly maskedCardNumber: string;
  readonly redactedArtifacts: AutomationArtifactCapture;
  readonly auditHash: string;
  readonly executedAt: string;
  readonly error?: string;
}

export class EncryptedCardProxyService {
  private readonly vaultService: UserCredentialVaultService;

  public constructor(vaultService?: UserCredentialVaultService) {
    this.vaultService = vaultService ?? new UserCredentialVaultService();
  }

  public getVaultService(): UserCredentialVaultService {
    return this.vaultService;
  }

  /**
   * Resolves a card credential from the vault ensuring operator double confirmation
   * and executes checkout automation with strict offensive redaction.
   */
  public async executeWithRedactedProxy<TResult>(
    input: EncryptedCardProxyExecutionInput<TResult>,
  ): Promise<EncryptedCardProxyExecutionResult<TResult>> {
    const executedAt = new Date().toISOString();

    if (!this.vaultService.isUnlocked()) {
      return {
        success: false,
        maskedCardNumber: '****',
        redactedArtifacts: EncryptedCardRedactionInterceptor.redactAutomationArtifact({
          consoleLogs: input.consoleLogs,
          networkDumps: input.networkDumps,
        }),
        auditHash: '',
        executedAt,
        error: 'Credential vault is locked. Cannot resolve encrypted card.',
      };
    }

    let cardItem: CardCredentialItem;
    try {
      const resolved = this.vaultService.resolveSecret(input.secretRefId, {
        actorId: input.actorId ?? 'zavorth-runtime',
        doubleConfirmationConfirmed: input.doubleConfirmationConfirmed ?? false,
      });

      if (resolved.kind !== 'card') {
        throw new Error(`SecretRef "${input.secretRefId}" is not a card credential (kind: ${resolved.kind})`);
      }
      cardItem = resolved as CardCredentialItem;
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        maskedCardNumber: '****',
        redactedArtifacts: EncryptedCardRedactionInterceptor.redactAutomationArtifact({
          consoleLogs: input.consoleLogs,
          networkDumps: input.networkDumps,
        }),
        auditHash: '',
        executedAt,
        error: errorMessage,
      };
    }

    const maskedCardNumber = EncryptedCardRedactionInterceptor.maskPan(cardItem.cardNumber);

    try {
      // Execute the automation inside the protected boundary
      const executionResult = await input.runAutomation(cardItem);

      // Redact all captured logs, dumps, and artifacts
      const rawArtifacts: AutomationArtifactCapture = {
        scenarioName: `card-checkout-${input.domain}`,
        consoleLogs: input.consoleLogs,
        networkDumps: input.networkDumps,
      };
      const redactedArtifacts = EncryptedCardRedactionInterceptor.redactAutomationArtifact(rawArtifacts);

      const auditPayload = JSON.stringify({
        secretRefId: input.secretRefId,
        domain: input.domain,
        maskedCardNumber,
        executedAt,
      });
      const auditHash = createHash('sha256').update(auditPayload).digest('hex');

      return {
        success: true,
        result: executionResult,
        maskedCardNumber,
        redactedArtifacts,
        auditHash,
        executedAt,
      };
    } catch (automationErr: unknown) {
      const errorMessage = automationErr instanceof Error ? automationErr.message : String(automationErr);
      const redactedErrorMessage = EncryptedCardRedactionInterceptor.redactString(errorMessage);

      const rawArtifacts: AutomationArtifactCapture = {
        scenarioName: `card-checkout-failure-${input.domain}`,
        consoleLogs: input.consoleLogs,
        networkDumps: input.networkDumps,
      };
      const redactedArtifacts = EncryptedCardRedactionInterceptor.redactAutomationArtifact(rawArtifacts);

      return {
        success: false,
        maskedCardNumber,
        redactedArtifacts,
        auditHash: '',
        executedAt,
        error: redactedErrorMessage,
      };
    }
  }

  /**
   * Helper to register a new card securely into the vault.
   */
  public storeCardCredential(input: {
    domain: string;
    cardNumber: string;
    expMonth: string;
    expYear: string;
    cvv: string;
    cardholderName?: string;
    title?: string;
  }): ExternalAgentSecretRef {
    return this.vaultService.store({
      kind: 'card',
      domain: input.domain,
      cardNumber: input.cardNumber,
      expMonth: input.expMonth,
      expYear: input.expYear,
      cvv: input.cvv,
      cardholderName: input.cardholderName,
      title: input.title ?? `Card for ${input.domain}`,
      requiresDoubleConfirmation: true,
    });
  }
}
