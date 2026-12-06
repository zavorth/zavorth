import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { logger } from '../../../logger.js';
import { TotpService } from './TotpService.js';
import {
  VaultAuditReceiptService,
  VaultAuditReceipt,
  VaultAuditAction,
} from './VaultAuditReceiptService.js';

export type CredentialKind = 'login' | 'api_key' | 'card' | 'totp';

/**
 * Typed error raised whenever an actor tries to access a credential it does not
 * own (or cannot prove ownership of). Never carries secret material.
 */
export class AccessDeniedError extends Error {
  public readonly code: 'ACCESS_DENIED' = 'ACCESS_DENIED';

  constructor(message: string) {
    super(message);
    this.name = 'AccessDeniedError';
  }
}

/**
 * Canonical identity used by internal runtime services that resolve legacy
 * (owner-less) credentials without an explicit acting agent.
 */
export const RUNTIME_SYSTEM_ACTOR_ID = 'zavorth-runtime';

export interface BaseCredentialItem {
  id: string;
  domain: string;
  kind: CredentialKind;
  title?: string;
  notes?: string;
  /**
   * Agent/persona id that owns this credential. Undefined marks legacy
   * operator-owned credentials created before actor isolation existed.
   */
  readonly ownerId?: string;
  createdAt: string;
  updatedAt: string;
  requiresDoubleConfirmation?: boolean;
  metadata?: Record<string, string>;
}

export interface LoginCredentialItem extends BaseCredentialItem {
  kind: 'login';
  username: string;
  password: string;
  totpSecret?: string;
}

export interface ApiKeyCredentialItem extends BaseCredentialItem {
  kind: 'api_key';
  key: string;
  headerName?: string;
}

export interface CardCredentialItem extends BaseCredentialItem {
  kind: 'card';
  cardholderName?: string;
  cardNumber: string;
  expMonth: string;
  expYear: string;
  cvv: string;
}

export interface TotpCredentialItem extends BaseCredentialItem {
  kind: 'totp';
  totpSecret: string;
  algorithm?: 'sha1' | 'sha256' | 'sha512';
  digits?: number;
  period?: number;
}

export type CredentialItem =
  | LoginCredentialItem
  | ApiKeyCredentialItem
  | CardCredentialItem
  | TotpCredentialItem;

export type StoreCredentialItemInput =
  | (Omit<LoginCredentialItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string })
  | (Omit<ApiKeyCredentialItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string })
  | (Omit<CardCredentialItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string })
  | (Omit<TotpCredentialItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string });

export interface ExternalAgentSecretRef {
  id: string;
  domain: string;
  credentialKind: CredentialKind;
  nativeContract: 'ExternalAgentSecretRef/v1';
  title?: string;
  /** Owner of the referenced credential; undefined for legacy operator credentials. */
  readonly ownerId?: string;
  requiresDoubleConfirmation: boolean;
  createdAt: string;
}

export interface RedactedCredentialView {
  id: string;
  domain: string;
  kind: CredentialKind;
  title?: string;
  username?: string;
  maskedSecret: string;
  hasTotp: boolean;
  requiresDoubleConfirmation: boolean;
  createdAt: string;
  updatedAt: string;
  secretRef: ExternalAgentSecretRef;
}

export interface EncryptedVaultPayload {
  version: number;
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface UserCredentialVaultOptions {
  storagePath?: string;
  receiptService?: VaultAuditReceiptService;
  totpService?: TotpService;
  masterKey?: string;
}

/**
 * Context required to resolve a secret. `actorId` is mandatory: the vault
 * validates it against the credential owner before returning any item.
 * Legacy credentials (no `ownerId`) remain resolvable for retrocompat.
 */
export interface ResolveSecretContext {
  actorId: string;
  doubleConfirmationConfirmed?: boolean;
}

/** Optional actor context for vault mutations (store, delete, generate TOTP). */
export interface VaultActorContext {
  actorId?: string;
}

/**
 * Actor-scoped view over the single credential vault. It is NOT a second
 * vault: every method delegates to the same backing service with the actor
 * id fixed, so a scoped agent can only touch credentials it owns (plus
 * legacy operator credentials, per retrocompat policy).
 */
export interface AgentCredentialVaultPort {
  resolveSecret(
    secretRefId: string,
    context?: { doubleConfirmationConfirmed?: boolean },
  ): CredentialItem;
  list(filter?: { domain?: string; kind?: CredentialKind }): RedactedCredentialView[];
  store(itemInput: StoreCredentialItemInput): ExternalAgentSecretRef;
}

function normalizeActorId(actorId: string | null | undefined): string | null {
  if (typeof actorId !== 'string') {
    return null;
  }
  const trimmed = actorId.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface VaultAgentAccessDecision {
  readonly policy: 'ask' | 'allow' | 'deny';
  readonly allowed: boolean;
  readonly requiresApproval: boolean;
}

export type VaultAgentPolicyEvaluator = (agentId: string) => VaultAgentAccessDecision;

export class UserCredentialVaultService {
  private readonly storagePath: string;
  private readonly receiptService: VaultAuditReceiptService;
  private readonly totpService: TotpService;
  private agentPolicyEvaluator: VaultAgentPolicyEvaluator | null = null;
  private derivedKey: Buffer | null = null;

  public setAgentPolicyEvaluator(evaluator: VaultAgentPolicyEvaluator | null): void {
    this.agentPolicyEvaluator = evaluator;
  }
  private currentSalt: Buffer | null = null;
  private items: Map<string, CredentialItem> = new Map();
  private unlocked = false;

  constructor(options: UserCredentialVaultOptions = {}) {
    this.storagePath =
      options.storagePath ||
      path.resolve(process.cwd(), '.zavorth', 'vault', 'vault.enc');
    this.receiptService =
      options.receiptService || new VaultAuditReceiptService();
    this.totpService = options.totpService || new TotpService();

    if (options.masterKey) {
      this.unlock(options.masterKey);
    }
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public getStoragePath(): string {
    return this.storagePath;
  }

  public unlock(masterKey: string): boolean {
    const keyString = String(masterKey || '').trim();
    if (!keyString) {
      throw new Error('Master key cannot be empty.');
    }

    if (!fs.existsSync(this.storagePath)) {
      const salt = crypto.randomBytes(32);
      this.currentSalt = salt;
      this.derivedKey = crypto.pbkdf2Sync(
        keyString,
        salt,
        100000,
        32,
        'sha256',
      );
      this.items.clear();
      this.unlocked = true;
      this.persistEncryptedState(salt);
      this.receiptService.emit({
        action: 'unlock',
        status: 'success',
        summary: 'Initialized new encrypted vault and unlocked successfully.',
      });
      return true;
    }

    try {
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      const payload = JSON.parse(raw) as EncryptedVaultPayload;

      if (!payload.salt || !payload.iv || !payload.tag || !payload.ciphertext) {
        throw new Error('Malformed vault file structure.');
      }

      const salt = Buffer.from(payload.salt, 'hex');
      const derived = crypto.pbkdf2Sync(
        keyString,
        salt,
        100000,
        32,
        'sha256',
      );
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        derived,
        Buffer.from(payload.iv, 'hex'),
      );
      decipher.setAuthTag(Buffer.from(payload.tag, 'hex'));

      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(payload.ciphertext, 'hex')),
        decipher.final(),
      ]).toString('utf8');

      const rawItems = JSON.parse(decrypted) as CredentialItem[];
      this.items.clear();
      for (const item of rawItems) {
        this.items.set(item.id, item);
      }

      this.currentSalt = salt;
      this.derivedKey = derived;
      this.unlocked = true;

      this.receiptService.emit({
        action: 'unlock',
        status: 'success',
        summary: `Vault unlocked with ${this.items.size} credential(s) loaded.`,
      });
      return true;
    } catch (error: unknown) {
      this.derivedKey = null;
      this.currentSalt = null;
      this.unlocked = false;
      this.items.clear();
      const message = error instanceof Error ? error.message : String(error);
      this.receiptService.emit({
        action: 'unlock',
        status: 'failed',
        summary: `Failed to unlock vault: ${message}`,
      });
      throw new Error(`Vault unlock failed: ${message}`);
    }
  }

  public lock(): void {
    if (this.derivedKey) {
      this.derivedKey.fill(0);
    }
    this.derivedKey = null;
    this.currentSalt = null;
    this.items.clear();
    this.unlocked = false;

    this.receiptService.emit({
      action: 'lock',
      status: 'success',
      summary: 'Vault locked and secret keys purged from memory.',
    });
  }

  public store(
    itemInput: StoreCredentialItemInput,
    context?: VaultActorContext,
  ): ExternalAgentSecretRef {
    this.assertUnlocked();

    const contextActorId = normalizeActorId(context?.actorId);
    const inputOwnerId = normalizeActorId(itemInput.ownerId);
    const ownerId = inputOwnerId ?? contextActorId ?? undefined;

    const now = new Date().toISOString();
    const id = itemInput.id || `cred-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const requiresDoubleConfirmation =
      itemInput.kind === 'card' ? true : Boolean(itemInput.requiresDoubleConfirmation);

    const completeItem = {
      ...itemInput,
      ...(ownerId !== undefined ? { ownerId } : {}),
      id,
      requiresDoubleConfirmation,
      createdAt: now,
      updatedAt: now,
    } as CredentialItem;

    this.items.set(id, completeItem);
    this.save();

    const secretRef = this.buildSecretRef(completeItem);

    this.receiptService.emit({
      action: 'store',
      itemId: id,
      domain: completeItem.domain,
      secretRefId: secretRef.id,
      status: 'success',
      actorId: ownerId ?? null,
      summary: `Stored credential '${completeItem.kind}' for domain '${completeItem.domain}'.`,
    });

    return secretRef;
  }

  public list(filter?: {
    domain?: string;
    kind?: CredentialKind;
    actorId?: string;
  }): RedactedCredentialView[] {
    this.assertUnlocked();

    const normalizedDomain = filter?.domain ? filter.domain.toLowerCase().trim() : null;
    const kindFilter = filter?.kind || null;
    const actorFilter = normalizeActorId(filter?.actorId);

    const views: RedactedCredentialView[] = [];

    for (const item of this.items.values()) {
      if (normalizedDomain && !item.domain.toLowerCase().includes(normalizedDomain)) {
        continue;
      }
      if (kindFilter && item.kind !== kindFilter) {
        continue;
      }
      // Scoped listing: the actor sees its own credentials plus legacy
      // (owner-less) operator credentials. No actorId = global operator view.
      if (
        actorFilter !== null &&
        item.ownerId !== undefined &&
        item.ownerId !== actorFilter
      ) {
        continue;
      }

      views.push(this.redactItem(item));
    }

    this.receiptService.emit({
      action: 'list',
      status: 'success',
      actorId: actorFilter,
      summary:
        actorFilter !== null
          ? `Listed ${views.length} credential(s) matching filter scoped to actor '${actorFilter}'.`
          : `Listed ${views.length} credential(s) matching filter.`,
    });

    return views;
  }

  public getSecretRef(id: string): ExternalAgentSecretRef | null {
    this.assertUnlocked();
    const item = this.items.get(id);
    if (!item) {
      return null;
    }
    return this.buildSecretRef(item);
  }

  /**
   * Returns an actor-scoped view over this same vault (never a second vault).
   * All operations are pinned to `actorId`, so the returned port cannot read,
   * list, or create credentials owned by other actors.
   */
  public getAgentCredentialVault(actorId: string): AgentCredentialVaultPort {
    const scopedActorId = normalizeActorId(actorId);
    if (scopedActorId === null) {
      throw new Error('A non-empty actor id is required to create an actor-scoped credential vault view.');
    }

    return {
      resolveSecret: (
        secretRefId: string,
        context?: { doubleConfirmationConfirmed?: boolean },
      ) =>
        this.resolveSecret(secretRefId, {
          actorId: scopedActorId,
          doubleConfirmationConfirmed: context?.doubleConfirmationConfirmed,
        }),
      list: (filter?: { domain?: string; kind?: CredentialKind }) =>
        this.list({
          domain: filter?.domain,
          kind: filter?.kind,
          actorId: scopedActorId,
        }),
      store: (itemInput: StoreCredentialItemInput) => {
        const inputOwnerId = normalizeActorId(itemInput.ownerId);
        if (inputOwnerId !== null && inputOwnerId !== scopedActorId) {
          throw new AccessDeniedError(
            `AccessDenied: Actor '${scopedActorId}' cannot store credentials owned by actor '${inputOwnerId}'.`,
          );
        }
        return this.store(itemInput, { actorId: scopedActorId });
      },
    };
  }

  public resolveSecret(
    secretRefId: string,
    context?: ResolveSecretContext,
  ): CredentialItem {
    this.assertUnlocked();

    const item = this.items.get(secretRefId);
    if (!item) {
      this.receiptService.emit({
        action: 'read',
        secretRefId,
        status: 'failed',
        actorId: context?.actorId || null,
        summary: `SecretRef '${secretRefId}' not found in vault.`,
      });
      throw new Error(`Credential with SecretRef '${secretRefId}' not found.`);
    }

    // Actor isolation: owned credentials can only be resolved by their owner.
    // A missing actorId cannot prove possession, so it is denied as well.
    // Legacy credentials (no ownerId) stay resolvable for retrocompat.
    const actorId = normalizeActorId(context?.actorId);
    if (item.ownerId !== undefined && actorId !== item.ownerId) {
      const summary =
        actorId === null
          ? `AccessDenied: credential '${item.id}' is owned by actor '${item.ownerId}' and requires a matching actorId to be resolved.`
          : `AccessDenied: credential '${item.id}' is owned by actor '${item.ownerId}' and cannot be resolved by actor '${actorId}'.`;
      this.receiptService.emit({
        action: item.kind === 'card' ? 'card_access' : 'read',
        itemId: item.id,
        domain: item.domain,
        secretRefId: item.id,
        status: 'failed',
        doubleConfirmationConfirmed: context?.doubleConfirmationConfirmed ?? null,
        actorId,
        summary,
      });
      throw new AccessDeniedError(
        actorId === null
          ? `AccessDenied: Credential '${item.id}' is owned by actor '${item.ownerId}' and requires a matching actorId to be resolved.`
          : `AccessDenied: Credential '${item.id}' is owned by actor '${item.ownerId}' and cannot be resolved by actor '${actorId}'.`,
      );
    }

    if (
      this.agentPolicyEvaluator &&
      actorId !== null &&
      actorId !== RUNTIME_SYSTEM_ACTOR_ID
    ) {
      const decision = this.agentPolicyEvaluator(actorId);
      if (decision.policy === 'deny') {
        const summary = `AccessDenied: Agent '${actorId}' is blocked from reading vault credential '${item.id}' by operator policy.`;
        this.receiptService.emit({
          action: item.kind === 'card' ? 'card_access' : 'read',
          itemId: item.id,
          domain: item.domain,
          secretRefId: item.id,
          status: 'failed',
          doubleConfirmationConfirmed: context?.doubleConfirmationConfirmed ?? null,
          actorId,
          summary,
        });
        throw new AccessDeniedError(summary);
      }
      if (decision.requiresApproval && context?.doubleConfirmationConfirmed !== true) {
        const summary = `AccessDenied: Agent '${actorId}' requires explicit operator approval before reading vault credential '${item.id}'.`;
        this.receiptService.emit({
          action: item.kind === 'card' ? 'card_access' : 'read',
          itemId: item.id,
          domain: item.domain,
          secretRefId: item.id,
          status: 'approval_required',
          doubleConfirmationConfirmed: false,
          actorId,
          summary,
        });
        throw new AccessDeniedError(summary);
      }
    }

    if (item.requiresDoubleConfirmation === true) {
      if (context?.doubleConfirmationConfirmed !== true) {
        this.receiptService.emit({
          action: item.kind === 'card' ? 'card_access' : 'read',
          itemId: item.id,
          domain: item.domain,
          secretRefId: item.id,
          status: 'approval_required',
          doubleConfirmationConfirmed: false,
          actorId: context?.actorId || null,
          summary: `Double-confirmation required for sensitive credential '${item.id}'. Access denied.`,
        });
        throw new Error(
          `AccessDenied: Credential '${item.id}' requires explicit operator double-confirmation.`,
        );
      }
    }

    this.receiptService.emit({
      action: item.kind === 'card' ? 'card_access' : 'read',
      itemId: item.id,
      domain: item.domain,
      secretRefId: item.id,
      status: 'success',
      doubleConfirmationConfirmed: context?.doubleConfirmationConfirmed ?? null,
      actorId: context?.actorId || null,
      summary: `Secret resolved internally for domain '${item.domain}'.`,
    });

    return JSON.parse(JSON.stringify(item)) as CredentialItem;
  }

  public generateTotp(
    itemId: string,
    timestampMs = Date.now(),
    context?: VaultActorContext,
  ): { token: string; expiresInSeconds: number; period: number } {
    this.assertUnlocked();

    const item = this.items.get(itemId);
    if (!item) {
      throw new Error(`Credential '${itemId}' not found in vault.`);
    }

    // A TOTP token is secret-derived material: enforce the same ownership
    // rule as resolveSecret.
    this.assertActorOwnsItem(item, context, 'totp', 'generate a TOTP token for');

    let rawSecret: string | undefined;
    let algorithm: 'sha1' | 'sha256' | 'sha512' = 'sha1';
    let digits = 6;
    let period = 30;

    if (item.kind === 'totp') {
      rawSecret = item.totpSecret;
      algorithm = item.algorithm || 'sha1';
      digits = item.digits || 6;
      period = item.period || 30;
    } else if (item.kind === 'login' && item.totpSecret) {
      rawSecret = item.totpSecret;
    }

    if (!rawSecret) {
      throw new Error(`Credential '${itemId}' does not contain a TOTP secret.`);
    }

    const result = this.totpService.generate(rawSecret, timestampMs, {
      algorithm,
      digits,
      period,
    });

    this.receiptService.emit({
      action: 'totp',
      itemId: item.id,
      domain: item.domain,
      status: 'success',
      actorId: normalizeActorId(context?.actorId),
      summary: `Generated TOTP token for domain '${item.domain}' (expires in ${result.expiresInSeconds}s).`,
    });

    return {
      token: result.token,
      expiresInSeconds: result.expiresInSeconds,
      period: result.period,
    };
  }

  public delete(id: string, context?: VaultActorContext): boolean {
    this.assertUnlocked();
    const existing = this.items.get(id);
    if (!existing) {
      return false;
    }

    // Destructive actions fail closed: a scoped actor may only delete
    // credentials it owns. Legacy (owner-less) credentials are operator-only.
    const actorId = normalizeActorId(context?.actorId);
    if (actorId !== null && existing.ownerId !== actorId) {
      const summary =
        existing.ownerId === undefined
          ? `AccessDenied: legacy credential '${id}' can only be deleted by the operator (no actor scope).`
          : `AccessDenied: credential '${id}' is owned by actor '${existing.ownerId}' and cannot be deleted by actor '${actorId}'.`;
      this.receiptService.emit({
        action: 'store',
        itemId: id,
        domain: existing.domain,
        status: 'failed',
        actorId,
        summary,
      });
      throw new AccessDeniedError(
        existing.ownerId === undefined
          ? `AccessDenied: Legacy credential '${id}' can only be deleted by the operator (no actor scope).`
          : `AccessDenied: Credential '${id}' is owned by actor '${existing.ownerId}' and cannot be deleted by actor '${actorId}'.`,
      );
    }

    this.items.delete(id);
    this.save();

    this.receiptService.emit({
      action: 'store',
      itemId: id,
      domain: existing.domain,
      status: 'success',
      actorId: existing.ownerId ?? null,
      summary: `Deleted credential '${id}' from vault.`,
    });

    return true;
  }

  public importCredentials(
    format: 'json' | 'csv' | '1password' | 'bitwarden',
    data: string,
  ): { importedCount: number; items: ExternalAgentSecretRef[] } {
    this.assertUnlocked();

    const parsedItems: StoreCredentialItemInput[] = [];

    switch (format) {
      case 'json':
      case '1password':
      case 'bitwarden': {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          for (const raw of parsed) {
            if (raw && typeof raw === 'object' && typeof raw.domain === 'string') {
              parsedItems.push(raw as StoreCredentialItemInput);
            }
          }
        }
        break;
      }
      case 'csv': {
        const lines = data.split(/\r?\n/).filter((line) => line.trim().length > 0);
        if (lines.length > 1) {
          const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
          const domainIdx = header.indexOf('domain');
          const userIdx = header.indexOf('username');
          const passIdx = header.indexOf('password');
          const totpIdx = header.indexOf('totpsecret');

          for (let i = 1; i < lines.length; i += 1) {
            const cols = lines[i].split(',').map((c) => c.trim());
            const domain = domainIdx >= 0 ? cols[domainIdx] : '';
            const username = userIdx >= 0 ? cols[userIdx] : '';
            const password = passIdx >= 0 ? cols[passIdx] : '';
            const totpSecret = totpIdx >= 0 ? cols[totpIdx] : undefined;

            if (domain && username && password) {
              parsedItems.push({
                domain,
                kind: 'login',
                username,
                password,
                totpSecret: totpSecret || undefined,
              });
            }
          }
        }
        break;
      }
    }

    const refs: ExternalAgentSecretRef[] = [];
    for (const item of parsedItems) {
      const ref = this.store(item);
      refs.push(ref);
    }

    this.receiptService.emit({
      action: 'import',
      status: 'success',
      summary: `Imported ${refs.length} credential(s) via format '${format}'.`,
    });

    return {
      importedCount: refs.length,
      items: refs,
    };
  }

  private redactItem(item: CredentialItem): RedactedCredentialView {
    let maskedSecret = '********';
    let username: string | undefined;
    let hasTotp = false;

    if (item.kind === 'login') {
      username = item.username;
      hasTotp = Boolean(item.totpSecret);
      maskedSecret = '********';
    } else if (item.kind === 'api_key') {
      const key = item.key;
      maskedSecret = key.length > 8 ? `${key.slice(0, 4)}...${key.slice(-4)}` : '****';
    } else if (item.kind === 'card') {
      const num = item.cardNumber.replace(/\s+/g, '');
      const last4 = num.slice(-4);
      maskedSecret = `**** **** **** ${last4}`;
    } else if (item.kind === 'totp') {
      hasTotp = true;
      maskedSecret = 'TOTP-CONFIGURED';
    }

    return {
      id: item.id,
      domain: item.domain,
      kind: item.kind,
      title: item.title,
      username,
      maskedSecret,
      hasTotp,
      requiresDoubleConfirmation: Boolean(item.requiresDoubleConfirmation),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      secretRef: this.buildSecretRef(item),
    };
  }

  private buildSecretRef(item: CredentialItem): ExternalAgentSecretRef {
    return {
      id: item.id,
      domain: item.domain,
      credentialKind: item.kind,
      nativeContract: 'ExternalAgentSecretRef/v1',
      title: item.title,
      ...(item.ownerId !== undefined ? { ownerId: item.ownerId } : {}),
      requiresDoubleConfirmation: Boolean(item.requiresDoubleConfirmation),
      createdAt: item.createdAt,
    };
  }

  /**
   * Shared ownership guard for secret-derived operations. Owned credentials
   * require an exact actorId match; a missing actorId cannot prove possession
   * and is denied. Legacy credentials (no ownerId) remain accessible for
   * retrocompat with operator/runtime flows.
   */
  private assertActorOwnsItem(
    item: CredentialItem,
    context: VaultActorContext | undefined,
    auditAction: VaultAuditAction,
    actionLabel: string,
  ): void {
    if (item.ownerId === undefined) {
      return;
    }

    const actorId = normalizeActorId(context?.actorId);
    if (actorId === item.ownerId) {
      return;
    }

    this.receiptService.emit({
      action: auditAction,
      itemId: item.id,
      domain: item.domain,
      secretRefId: item.id,
      status: 'failed',
      actorId,
      summary: `AccessDenied: actor '${actorId ?? 'unknown'}' cannot ${actionLabel} credential '${item.id}' owned by actor '${item.ownerId}'.`,
    });
    throw new AccessDeniedError(
      `AccessDenied: Actor '${actorId ?? 'unknown'}' cannot ${actionLabel} credential '${item.id}' owned by actor '${item.ownerId}'.`,
    );
  }

  private save(): void {
    if (!this.unlocked || !this.derivedKey || !this.currentSalt) {
      throw new Error('Cannot save credentials: vault is locked.');
    }

    this.persistEncryptedState(this.currentSalt);
  }

  private persistEncryptedState(salt: Buffer): void {
    if (!this.derivedKey) {
      throw new Error('Missing encryption key.');
    }

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.derivedKey, iv);

    const serialized = JSON.stringify(Array.from(this.items.values()));
    const ciphertext = Buffer.concat([
      cipher.update(serialized, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();

    const payload: EncryptedVaultPayload = {
      version: 1,
      salt: salt.toString('hex'),
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      ciphertext: ciphertext.toString('hex'),
    };

    const targetDir = path.dirname(this.storagePath);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(this.storagePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  private assertUnlocked(): void {
    if (!this.unlocked || !this.derivedKey) {
      throw new Error('Vault is locked. You must call unlock(masterKey) before accessing credentials.');
    }
  }
}

let globalVaultServiceInstance: UserCredentialVaultService | null = null;

export function getGlobalUserCredentialVault(
  options?: UserCredentialVaultOptions,
): UserCredentialVaultService {
  if (!globalVaultServiceInstance) {
    globalVaultServiceInstance = new UserCredentialVaultService(options);
  }
  return globalVaultServiceInstance;
}

export function resetGlobalUserCredentialVault(): void {
  if (globalVaultServiceInstance) {
    globalVaultServiceInstance.lock();
  }
  globalVaultServiceInstance = null;
}

