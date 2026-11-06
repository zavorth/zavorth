import { z } from 'zod';
import {
  IZavorthTool,
  ToolCategory,
  ToolDangerLevel,
  ToolExecutionResult,
  TrustedToolExecutionContext,
} from '../tool-runtime/types/IZavorthTool.js';
import {
  UserCredentialVaultService,
  getGlobalUserCredentialVault,
  CredentialKind,
  ExternalAgentSecretRef,
} from '../../../domain/security/vault/UserCredentialVaultService.js';
import { logger } from '../../../logger.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';

interface VaultManageParams {
  action: 'status' | 'unlock' | 'lock' | 'list' | 'store' | 'generate_totp' | 'delete' | 'import';
  masterKey?: string;
  domain?: string;
  kind?: CredentialKind;
  title?: string;
  username?: string;
  password?: string;
  totpSecret?: string;
  key?: string;
  headerName?: string;
  cardNumber?: string;
  expMonth?: string;
  expYear?: string;
  cvv?: string;
  cardholderName?: string;
  itemId?: string;
  importFormat?: 'json' | 'csv' | '1password' | 'bitwarden';
  importData?: string;
}

export class VaultManageTool implements IZavorthTool {
  public readonly name = 'vault_manage';
  public readonly description =
    'Manages the encrypted user credential vault: check status, unlock, lock, list redacted credentials (with opaque SecretRefs), store credentials, generate TOTP codes, delete items, and import credentials. Raw secrets are encrypted with AES-256-GCM at rest and never exposed directly in outputs.';
  public readonly category: ToolCategory = 'INTERNAL';
  public readonly dangerLevel: ToolDangerLevel = 'dangerous';
  public readonly requiresPermission = false;

  public readonly schema = z.object({
    action: z
      .enum(['status', 'unlock', 'lock', 'list', 'store', 'generate_totp', 'delete', 'import'])
      .describe('Action to perform on the vault.'),
    masterKey: z.string().optional().describe('Master key to unlock or initialize the vault.'),
    domain: z.string().optional().describe('Target domain or service name (e.g. "github.com", "openai.com").'),
    kind: z.enum(['login', 'api_key', 'card', 'totp']).optional().describe('Kind of credential to store.'),
    title: z.string().optional().describe('Optional human-readable title.'),
    username: z.string().optional().describe('Username or email for login credentials.'),
    password: z.string().optional().describe('Password for login credentials.'),
    totpSecret: z.string().optional().describe('Base32 secret key for 2FA TOTP generation.'),
    key: z.string().optional().describe('API key token.'),
    headerName: z.string().optional().describe('Optional HTTP header name for API key.'),
    cardNumber: z.string().optional().describe('16-digit credit card number.'),
    expMonth: z.string().optional().describe('Expiration month (MM).'),
    expYear: z.string().optional().describe('Expiration year (YYYY).'),
    cvv: z.string().optional().describe('3 or 4 digit card CVV.'),
    cardholderName: z.string().optional().describe('Cardholder full name.'),
    itemId: z.string().optional().describe('Credential ID or SecretRef ID (for generate_totp, delete).'),
    importFormat: z.enum(['json', 'csv', '1password', 'bitwarden']).optional().describe('Import data format.'),
    importData: z.string().optional().describe('Raw data string to import.'),
  });

  constructor(
    private readonly vault: UserCredentialVaultService = getGlobalUserCredentialVault(),
    private readonly actorId?: string,
  ) {}

  public async execute(
    params: Record<string, unknown>,
    context?: TrustedToolExecutionContext,
  ): Promise<ToolExecutionResult> {
    const args = params as unknown as VaultManageParams;
    const action = args.action;
    // Identity is trusted-only: the constructor-level actor (agent-scoped tool
    // instances) wins, then the executor-provided execution-context actor, and
    // finally null (operator). Tool args are never an identity source, so no
    // model can spoof another agent's identity through this tool's arguments.
    // The globally registered instance is an operator surface (cross-actor
    // listing, operator-owned stores, legacy deletes); agents reach the vault
    // through scoped ports instead.
    const constructorActorId =
      typeof this.actorId === 'string' && this.actorId.trim().length > 0
        ? this.actorId.trim()
        : null;
    const contextActorId =
      typeof context?.actorId === 'string' && context.actorId.trim().length > 0
        ? context.actorId.trim()
        : null;
    const effectiveActorId: string | null = constructorActorId ?? contextActorId;

    try {
      switch (action) {
        case 'status': {
          const unlocked = this.vault.isUnlocked();
          return {
            success: true,
            message: `Vault is currently ${unlocked ? 'unlocked' : 'locked'}.`,
            data: {
              unlocked,
              storagePath: this.vault.getStoragePath(),
            },
          };
        }

        case 'unlock': {
          const key = args.masterKey || vaultKey.masterKey() || envString('VAULT_MASTER_KEY');
          if (!key) {
            return {
              success: false,
              error: 'Missing masterKey parameter and no vault key found in environment variables.',
            };
          }
          this.vault.unlock(key);
          return {
            success: true,
            message: 'Vault successfully unlocked.',
            data: {
              unlocked: true,
              storagePath: this.vault.getStoragePath(),
            },
          };
        }

        case 'lock': {
          this.vault.lock();
          return {
            success: true,
            message: 'Vault locked and in-memory cryptographic keys cleared.',
            data: { unlocked: false },
          };
        }

        case 'list': {
          if (!this.vault.isUnlocked()) {
            return {
              success: false,
              error: 'Vault is locked. Call vault_manage with action="unlock" first.',
            };
          }
          const items = this.vault.list({
            domain: args.domain,
            kind: args.kind,
            actorId: effectiveActorId ?? undefined,
          });
          return {
            success: true,
            message: `Retrieved ${items.length} redacted credential(s).`,
            data: { items },
          };
        }

        case 'store': {
          if (!this.vault.isUnlocked()) {
            return {
              success: false,
              error: 'Vault is locked. Call vault_manage with action="unlock" first.',
            };
          }

          if (!args.domain) {
            return { success: false, error: 'Domain is required to store a credential.' };
          }
          if (!args.kind) {
            return { success: false, error: 'Kind is required to store a credential (login, api_key, card, totp).' };
          }

          let secretRef: ExternalAgentSecretRef;

          switch (args.kind) {
            case 'login': {
              if (!args.username || !args.password) {
                return { success: false, error: 'Both username and password are required for login credentials.' };
              }
              secretRef = this.vault.store({
                domain: args.domain,
                kind: 'login',
                title: args.title,
                username: args.username,
                password: args.password,
                totpSecret: args.totpSecret,
              }, { actorId: effectiveActorId ?? undefined });
              break;
            }
            case 'api_key': {
              if (!args.key) {
                return { success: false, error: 'Key token is required for api_key credentials.' };
              }
              secretRef = this.vault.store({
                domain: args.domain,
                kind: 'api_key',
                title: args.title,
                key: args.key,
                headerName: args.headerName,
              }, { actorId: effectiveActorId ?? undefined });
              break;
            }
            case 'card': {
              if (!args.cardNumber || !args.expMonth || !args.expYear || !args.cvv) {
                return { success: false, error: 'cardNumber, expMonth, expYear, and cvv are required for card credentials.' };
              }
              secretRef = this.vault.store({
                domain: args.domain,
                kind: 'card',
                title: args.title,
                cardholderName: args.cardholderName,
                cardNumber: args.cardNumber,
                expMonth: args.expMonth,
                expYear: args.expYear,
                cvv: args.cvv,
                requiresDoubleConfirmation: true,
              }, { actorId: effectiveActorId ?? undefined });
              break;
            }
            case 'totp': {
              if (!args.totpSecret) {
                return { success: false, error: 'totpSecret is required for totp credentials.' };
              }
              secretRef = this.vault.store({
                domain: args.domain,
                kind: 'totp',
                title: args.title,
                totpSecret: args.totpSecret,
              }, { actorId: effectiveActorId ?? undefined });
              break;
            }
            default: {
              return { success: false, error: `Unsupported credential kind: ${String(args.kind)}` };
            }
          }

          return {
            success: true,
            message: `Credential stored successfully. Emitted opaque SecretRef '${secretRef.id}'.`,
            data: { secretRef },
          };
        }

        case 'generate_totp': {
          if (!this.vault.isUnlocked()) {
            return {
              success: false,
              error: 'Vault is locked. Call vault_manage with action="unlock" first.',
            };
          }
          if (!args.itemId) {
            return { success: false, error: 'itemId is required to generate TOTP.' };
          }
          const totp = this.vault.generateTotp(args.itemId, Date.now(), { actorId: effectiveActorId ?? undefined });
          return {
            success: true,
            message: `Generated TOTP token for credential '${args.itemId}'.`,
            data: {
              token: totp.token,
              expiresInSeconds: totp.expiresInSeconds,
              period: totp.period,
            },
          };
        }

        case 'delete': {
          if (!this.vault.isUnlocked()) {
            return {
              success: false,
              error: 'Vault is locked. Call vault_manage with action="unlock" first.',
            };
          }
          if (!args.itemId) {
            return { success: false, error: 'itemId is required to delete credential.' };
          }
          const deleted = this.vault.delete(args.itemId, { actorId: effectiveActorId ?? undefined });
          return {
            success: deleted,
            message: deleted ? `Credential '${args.itemId}' deleted.` : `Credential '${args.itemId}' not found.`,
            data: { deleted },
          };
        }

        case 'import': {
          if (!this.vault.isUnlocked()) {
            return {
              success: false,
              error: 'Vault is locked. Call vault_manage with action="unlock" first.',
            };
          }
          if (!args.importFormat || !args.importData) {
            return { success: false, error: 'Both importFormat and importData are required for import.' };
          }
          const result = this.vault.importCredentials(args.importFormat, args.importData);
          return {
            success: true,
            message: `Imported ${result.importedCount} credential(s) successfully.`,
            data: result,
          };
        }

        default:
          return { success: false, error: `Unsupported action: ${String(action)}` };
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[VaultManageTool] Action '${action}' failed: ${message}`);
      return { success: false, error: message };
    }
  }
}
