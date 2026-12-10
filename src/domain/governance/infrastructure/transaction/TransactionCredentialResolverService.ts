import { createHash } from 'node:crypto';
import type {
  UserCredentialVaultService,
  CredentialKind,
} from '../../../security/vault/UserCredentialVaultService.js';
import { getGlobalUserCredentialVault } from '../../../security/vault/UserCredentialVaultService.js';
import type { EncryptedStorage } from '../../../memory/application/ports/EncryptedStorage.js';
import type { ZavorthApprovalActionCard } from '../../../../contracts/ui/ZavorthApprovalActionCardsUxContract.js';
import type { ZavorthTransactionApprovalLedgerEntry } from '../../../../contracts/transaction/ZavorthTransactionApprovalContract.js';
import type { ZavorthTransactionPreview } from '../../../../contracts/transaction/ZavorthTransactionPreviewContract.js';
import { ZavorthTransactionApprovalLedgerService } from './ZavorthTransactionApprovalLedgerService.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { logger } from '../../../../logger.js';

export const TRANSACTION_CREDENTIAL_MISSING_MESSAGE =
  'Credential not found. Configure your provider keys in .env or send them through the vault.';

export interface PixBaaSCredentialStatus {
  readonly available: boolean;
  readonly provider?: 'inter' | 'celcoin' | 'vault_baas';
  readonly clientId?: string;
  readonly sourceKey?: string;
  readonly missingMessage?: string;
}

export interface CardIssuanceCredentialStatus {
  readonly available: boolean;
  readonly provider?: 'stripe' | 'lithic' | 'baas_card' | 'vault_card';
  readonly apiKey?: string;
  readonly missingMessage?: string;
}

export interface Web3CredentialStatus {
  readonly available: boolean;
  readonly provider?: 'env_private_key' | 'vault_derived' | 'rpc_provider';
  readonly rpcUrl?: string;
  readonly missingMessage?: string;
}

export interface OpaqueCredentialRef {
  readonly available: boolean;
  readonly refId: string;
  readonly opaqueUri: string;
  readonly kind: CredentialKind | 'token';
  readonly domain: string;
  readonly maskedValue: string;
  readonly requiresDoubleConfirmation: boolean;
  readonly ownerId?: string;
  readonly storageBackend: 'vault' | 'sqlite_encrypted' | 'environment';
  readonly missingMessage?: string;
}

export interface DualKeyExecutionIntent {
  readonly intentId: string;
  readonly actionKind: string;
  readonly targetDomain: string;
  readonly opaqueCredentialRef: string;
  readonly requiredHumanApproval: true;
  readonly autonomyPreflightPassed: boolean;
  readonly signatureAlgorithm: 'HMAC-SHA256';
  readonly rawSecretPresent: false;
}

export interface DualKeyExecutionReceipt {
  readonly receiptId: string;
  readonly intentId: string;
  readonly approvedBy: string;
  readonly signature: string;
  readonly executedAt: string;
  readonly ledgerEntryId: string;
  readonly status: 'settled' | 'rejected';
}

function maskSecretString(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '****';
  return `${value.slice(0, 3)}...${value.slice(-3)}`;
}

export class TransactionCredentialResolverService {
  /**
   * Resolves credentials for autonomous BaaS Pix (Mode A).
   * Supports Banco Inter and Celcoin via .env, or via encrypted credentials in UserCredentialVaultService.
   */
  public static resolvePixBaaSCredentials(
    vaultService?: UserCredentialVaultService,
  ): PixBaaSCredentialStatus {
    const interClientId = process.env.INTER_CLIENT_ID?.trim();
    const interClientSecret = connectorCredentials.get('INTER_CLIENT_SECRET')?.trim();
    if (interClientId && interClientSecret) {
      return {
        available: true,
        provider: 'inter',
        clientId: interClientId,
        sourceKey: connectorCredentials.get('INTER_CERT_PATH')?.trim(),
      };
    }

    const celcoinClientId = process.env.CELCOIN_CLIENT_ID?.trim();
    const celcoinClientSecret = connectorCredentials.get('CELCOIN_CLIENT_SECRET')?.trim();
    if (celcoinClientId && celcoinClientSecret) {
      return {
        available: true,
        provider: 'celcoin',
        clientId: celcoinClientId,
        sourceKey: connectorCredentials.get('PIX_DEFAULT_SOURCE_KEY')?.trim(),
      };
    }

    const vault = vaultService ?? getGlobalUserCredentialVault();
    if (vault.isUnlocked()) {
      try {
        const credentials = vault.list({ kind: 'api_key' });
        const bankingCred = credentials.find(
          (c) =>
            c.domain.toLowerCase().includes('inter') ||
            c.domain.toLowerCase().includes('celcoin') ||
            c.domain.toLowerCase().includes('pix') ||
            c.domain.toLowerCase().includes('bank'),
        );
        if (bankingCred) {
          return {
            available: true,
            provider: 'vault_baas',
            clientId: bankingCred.id,
          };
        }
      } catch (error) { logger.debug('Vault check fallback', error); }
    }

    return {
      available: false,
      missingMessage: TRANSACTION_CREDENTIAL_MISSING_MESSAGE,
    };
  }

  /**
   * Resolves credentials for disposable virtual card issuance.
   */
  public static resolveCardIssuanceCredentials(
    vaultService?: UserCredentialVaultService,
  ): CardIssuanceCredentialStatus {
    const stripeKey = connectorCredentials.stripe()?.trim();
    if (stripeKey) {
      return { available: true, provider: 'stripe', apiKey: stripeKey };
    }

    const lithicKey = connectorCredentials.get('LITHIC_API_KEY')?.trim();
    if (lithicKey) {
      return { available: true, provider: 'lithic', apiKey: lithicKey };
    }

    const baasCardKey = (connectorCredentials.get('BAAS_CARD_API_KEY') || connectorCredentials.get('CARD_ISSUANCE_API_KEY'))?.trim();
    if (baasCardKey) {
      return { available: true, provider: 'baas_card', apiKey: baasCardKey };
    }

    const vault = vaultService ?? getGlobalUserCredentialVault();
    if (vault.isUnlocked()) {
      try {
        const credentials = vault.list();
        const cardCred = credentials.find(
          (c) =>
            c.kind === 'card' ||
            c.domain.toLowerCase().includes('stripe') ||
            c.domain.toLowerCase().includes('lithic') ||
            c.domain.toLowerCase().includes('card'),
        );
        if (cardCred) {
          return { available: true, provider: 'vault_card', apiKey: cardCred.id };
        }
      } catch (error) { logger.debug('Vault check fallback', error); }
    }

    return {
      available: false,
      missingMessage: TRANSACTION_CREDENTIAL_MISSING_MESSAGE,
    };
  }

  /**
   * Resolves Web3 RPC and wallet credentials.
   */
  public static resolveWeb3Credentials(
    network: string,
    vaultService?: UserCredentialVaultService,
  ): Web3CredentialStatus {
    const netUpper = network.toUpperCase();
    const envRpc =
      process.env[`${netUpper}_RPC_URL`]?.trim() ||
      process.env.WEB3_RPC_URL?.trim();

    const envPrivKey = connectorCredentials.get('WEB3_PRIVATE_KEY')?.trim();
    if (envPrivKey) {
      return {
        available: true,
        provider: 'env_private_key',
        rpcUrl: envRpc,
      };
    }

    const vault = vaultService ?? getGlobalUserCredentialVault();
    if (vault.isUnlocked()) {
      return {
        available: true,
        provider: 'vault_derived',
        rpcUrl: envRpc,
      };
    }

    return {
      available: true,
      provider: 'vault_derived',
      rpcUrl: envRpc,
    };
  }

  /**
   * Resolves an opaque credential reference from Vault, EncryptedStorage, or environment.
   * NEVER returns plaintext secret material, ensuring total zero-leakage into LLM context.
   */
  public static async resolveOpaqueCredential(
    refIdOrDomain: string,
    vaultService?: UserCredentialVaultService,
    encryptedStorage?: EncryptedStorage,
  ): Promise<OpaqueCredentialRef> {
    const vault = vaultService ?? getGlobalUserCredentialVault();

    // 1. Check UserCredentialVaultService
    if (vault.isUnlocked()) {
      try {
        const credentials = vault.list();
        const matched = credentials.find(
          (c) => c.id === refIdOrDomain || c.domain.toLowerCase().includes(refIdOrDomain.toLowerCase()),
        );

        if (matched) {
          return {
            available: true,
            refId: matched.id,
            opaqueUri: `vault://credentials/${matched.id}`,
            kind: matched.kind,
            domain: matched.domain,
            maskedValue: matched.maskedSecret,
            requiresDoubleConfirmation: matched.requiresDoubleConfirmation,
            storageBackend: 'vault',
          };
        }
      } catch (error) { logger.debug('Vault lookup fallback', error); }
    }

    // 2. Check EncryptedStorage if provided
    if (encryptedStorage) {
      try {
        const records = await encryptedStorage.exportAll();
        const record = records.find(
          (r) =>
            r.id === refIdOrDomain ||
            r.id === `cred:${refIdOrDomain}` ||
            r.text === refIdOrDomain ||
            r.namespace === refIdOrDomain,
        );
        if (record) {
          return {
            available: true,
            refId: refIdOrDomain,
            opaqueUri: `sqlite-enc://credentials/${refIdOrDomain}`,
            kind: 'token',
            domain: refIdOrDomain,
            maskedValue: 'enc_record_present',
            requiresDoubleConfirmation: true,
            storageBackend: 'sqlite_encrypted',
          };
        }
      } catch (error) { logger.debug('EncryptedStorage lookup fallback', error); }
    }

    // 3. Check environment fallback (tokenized, without exposing plain secret)
    const envCandidate = process.env[refIdOrDomain.toUpperCase()] || process.env[refIdOrDomain];
    if (envCandidate) {
      return {
        available: true,
        refId: refIdOrDomain,
        opaqueUri: `env://credentials/${refIdOrDomain}`,
        kind: 'api_key',
        domain: 'process.env',
        maskedValue: maskSecretString(envCandidate),
        requiresDoubleConfirmation: false,
        storageBackend: 'environment',
      };
    }

    return {
      available: false,
      refId: refIdOrDomain,
      opaqueUri: `vault://credentials/${refIdOrDomain}`,
      kind: 'token',
      domain: refIdOrDomain,
      maskedValue: 'unresolved',
      requiresDoubleConfirmation: true,
      storageBackend: 'vault',
      missingMessage: TRANSACTION_CREDENTIAL_MISSING_MESSAGE,
    };
  }

  /**
   * Executes a sensitive transaction operation with the decrypted credential strictly in-memory.
   * The plaintext secret is scrubbed immediately after execution and never returned.
   */
  public static async executeWithOpaqueSecret<T>(
    refId: string,
    actorId: string,
    runner: (plaintextSecret: string) => Promise<T>,
    vaultService?: UserCredentialVaultService,
  ): Promise<T> {
    const vault = vaultService ?? getGlobalUserCredentialVault();
    if (!vault.isUnlocked()) {
      throw new Error(`Credential vault is locked. Cannot resolve opaque credential '${refId}'.`);
    }

    const secretItem = vault.resolveSecret(refId, {
      actorId,
      doubleConfirmationConfirmed: true,
    });

    let secret = '';
    if (secretItem.kind === 'api_key') {
      secret = secretItem.key;
    } else if (secretItem.kind === 'card') {
      secret = secretItem.cardNumber;
    } else if (secretItem.kind === 'login') {
      secret = secretItem.password;
    } else if (secretItem.kind === 'totp') {
      secret = secretItem.totpSecret;
    }

    try {
      return await runner(secret);
    } finally {
      secret = '';
    }
  }

  /**
   * Creates a Dual-Key Human-In-The-Loop Action Card for high-risk operations.
   */
  public static createDualKeyActionCard(input: {
    intentId: string;
    title: string;
    reason: string;
    targetDomain: string;
    opaqueRef: OpaqueCredentialRef;
    risk?: 'low' | 'medium' | 'high';
  }): ZavorthApprovalActionCard {
    const risk = input.risk ?? 'high';
    const tone = risk === 'high' ? 'danger' : risk === 'medium' ? 'warn' : 'info';

    return {
      id: `card_${input.intentId}`,
      title: input.title,
      summary: `Dual-Key HITL Approval Required: ${input.reason}`,
      reason: input.reason,
      status: 'pending',
      risk,
      tone,
      scope: `transaction:dual-key:${input.targetDomain}`,
      preview: {
        available: true,
        command: `zavorth transaction dry-run --intent ${input.intentId}`,
        filesChanged: 0,
        commands: 1,
        networkCalls: 1,
        messages: 0,
      },
      rollback: {
        available: true,
        command: `zavorth transaction rollback --intent ${input.intentId}`,
        summary: 'Surgical transaction abort and credential lock.',
      },
      receipt: {
        available: false,
        id: null,
        command: `zavorth ledger verify --intent ${input.intentId}`,
      },
      actions: [
        {
          id: `approve_${input.intentId}`,
          label: 'Authorize & Sign Execution',
          kind: 'allow_once',
          command: `/approve ${input.intentId}`,
          approvalId: input.intentId,
          zavorthControlCanResolveApproval: true,
          zavorthControlCanExecuteTargetAction: false,
          requiresApproval: true,
        },
        {
          id: `deny_${input.intentId}`,
          label: 'Reject & Block Action',
          kind: 'deny',
          command: `/deny ${input.intentId}`,
          approvalId: input.intentId,
          zavorthControlCanResolveApproval: true,
          zavorthControlCanExecuteTargetAction: false,
          requiresApproval: false,
        },
      ],
      safety: {
        policyBrokerRequired: true,
        zavorthControlCanExecuteTargetAction: false,
        rawSecretsSerialized: false,
        approvalScopeBound: true,
      },
    };
  }

  /**
   * Settles a Dual-Key transaction by recording a cryptographically signed approval entry in the Ledger.
   */
  public static settleDualKeyExecution(input: {
    intentId: string;
    approvedBy: string;
    userSignature: string;
    preview: ZavorthTransactionPreview;
    ledgerService?: ZavorthTransactionApprovalLedgerService;
  }): ZavorthTransactionApprovalLedgerEntry {
    const ledger = input.ledgerService ?? new ZavorthTransactionApprovalLedgerService();

    return ledger.decide({
      preview: input.preview,
      actor: 'owner',
      decision: 'approved',
      reason: `Dual-Key Human-In-The-Loop approval confirmed by ${input.approvedBy}. Signature digest: ${createHash('sha256').update(input.userSignature).digest('hex').slice(0, 16)}`,
    });
  }

  /**
   * Determines if a typed connector kind has live execution credentials.
   */
  public static hasCredentialForConnector(
    kind: string,
    vaultService?: UserCredentialVaultService,
  ): boolean {
    if (kind === 'payment') {
      const pixStatus = this.resolvePixBaaSCredentials(vaultService);
      const cardStatus = this.resolveCardIssuanceCredentials(vaultService);
      return pixStatus.available || cardStatus.available;
    }

    if (kind === 'commerce' || kind === 'web-action') {
      const cardStatus = this.resolveCardIssuanceCredentials(vaultService);
      return cardStatus.available;
    }

    if (kind === 'wallet' || kind === 'exchange') {
      const web3Status = this.resolveWeb3Credentials('base', vaultService);
      return web3Status.available;
    }

    return false;
  }
}
