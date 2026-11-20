/**
 * Agent Credential Grant Service (PLANO-5 L5).
 *
 * Manages scoped, ephemeral credential grants and encrypted vault persistence
 * at `data/runtime/external-agent-credentials/<profileId>/vault.enc`.
 *
 * Guarantees:
 * 1. Long-lived raw secrets are never passed into child process environments.
 * 2. Raw secrets are encrypted at rest with AES-256-GCM.
 * 3. Ephemeral tokens map to scoped grants with daily spend ceilings.
 * 4. Authorization decisions route through AccessDecisionPolicy (ask-owner posture).
 * 5. Instant killswitch revocation without leaving lingering state in child environments.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { logger } from '../../logger.js';
import {
  type AgentCredentialGrant,
  type CreateAgentCredentialGrantInput,
  isGrantActive,
} from '../../domain/ecosystem/domain/external-agents/AgentCredentialGrant.js';
import { AccessDecisionPolicy } from '../../domain/governance/domain/actors/policies/AccessDecisionPolicy.js';
import { UNIVERSAL_PROVIDER_CATALOG } from '../../domain/providers/catalog/UniversalProviderCatalog.js';

export interface EncryptedVaultPayload {
  readonly version: 1;
  readonly saltHex: string;
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly ciphertextHex: string;
}

interface VaultDecryptedData {
  readonly grants: AgentCredentialGrant[];
  readonly secrets: Record<string, string>; // grantId -> rawSecret
}

import type { ActorRegistryService } from '../actors/ActorRegistryService.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { isOwnerRole } from '../../domain/governance/domain/actors/OwnerAuthority.js';

export interface AgentCredentialGrantServiceRuntime {
  readonly now?: () => Date;
  readonly projectRoot?: string;
  readonly masterKey?: string;
  readonly vaultBaseDir?: string;
  readonly actorRegistry?: ActorRegistryService;
}

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PBKDF2_ITERATIONS = 100000;
const KEY_LENGTH_BYTES = 32;

export class AgentCredentialGrantService {
  private readonly now: () => Date;
  private readonly projectRoot: string;
  private readonly vaultBaseDir: string;
  private readonly masterKey: string;
  private readonly actorRegistry: ActorRegistryService | undefined;
  private readonly inMemoryGrants = new Map<string, AgentCredentialGrant>();
  private readonly inMemorySecrets = new Map<string, string>(); // grantId -> rawSecret
  private readonly tokenToGrantId = new Map<string, string>(); // ephemeralToken -> grantId

  constructor(runtime: AgentCredentialGrantServiceRuntime = {}) {
    this.now = runtime.now ?? (() => new Date());
    this.projectRoot = runtime.projectRoot ?? process.cwd();
    this.vaultBaseDir =
      runtime.vaultBaseDir ??
      path.join(this.projectRoot, 'data', 'runtime', 'external-agent-credentials');
    this.masterKey = runtime.masterKey ?? this.resolveMasterKey();
    this.actorRegistry = runtime.actorRegistry;
    this.loadAllVaults();
  }

  private resolveMasterKey(): string {
    const masterKey = vaultKey.credentialMasterKey();
    if (masterKey) {
      return masterKey;
    }
    const storageKey = secrets.get('STORAGE_ENCRYPTION_KEY');
    if (storageKey) {
      return storageKey;
    }
    const globalKeyPath = path.join(os.homedir(), '.zavorth', 'provider_master_key');
    try {
      if (fs.existsSync(globalKeyPath)) {
        return fs.readFileSync(globalKeyPath, 'utf8').trim();
      }
      const dir = path.dirname(globalKeyPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(globalKeyPath, generated, { mode: 0o600 });
      return generated;
    } catch {
      const fallbackLocalPath = path.join(this.projectRoot, 'data', 'runtime', '.master_key');
      if (fs.existsSync(fallbackLocalPath)) {
        return fs.readFileSync(fallbackLocalPath, 'utf8').trim();
      }
      const dir = path.dirname(fallbackLocalPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const generated = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(fallbackLocalPath, generated, { mode: 0o600 });
      return generated;
    }
  }

  private deriveKey(salt: Buffer): Buffer {
    return crypto.pbkdf2Sync(
      this.masterKey,
      salt,
      PBKDF2_ITERATIONS,
      KEY_LENGTH_BYTES,
      'sha256',
    );
  }

  private encrypt(plainText: string): EncryptedVaultPayload {
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const key = this.deriveKey(salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

    const ciphertext = Buffer.concat([
      cipher.update(plainText, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return {
      version: 1,
      saltHex: salt.toString('hex'),
      ivHex: iv.toString('hex'),
      authTagHex: authTag.toString('hex'),
      ciphertextHex: ciphertext.toString('hex'),
    };
  }

  private decrypt(payload: EncryptedVaultPayload): string {
    const salt = Buffer.from(payload.saltHex, 'hex');
    const iv = Buffer.from(payload.ivHex, 'hex');
    const authTag = Buffer.from(payload.authTagHex, 'hex');
    const ciphertext = Buffer.from(payload.ciphertextHex, 'hex');

    const key = this.deriveKey(salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    const plain = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  }

  private getVaultFilePath(profileId: string): string {
    return path.join(this.vaultBaseDir, profileId, 'vault.enc');
  }

  private persistProfileVault(profileId: string): void {
    const profileGrants: AgentCredentialGrant[] = [];
    const profileSecrets: Record<string, string> = {};

    for (const grant of this.inMemoryGrants.values()) {
      if (grant.profileId === profileId) {
        profileGrants.push(grant);
        const secret = this.inMemorySecrets.get(grant.id);
        if (secret && grant.status === 'active') {
          profileSecrets[grant.id] = secret;
        }
      }
    }

    const data: VaultDecryptedData = {
      grants: profileGrants,
      secrets: profileSecrets,
    };

    const filePath = this.getVaultFilePath(profileId);
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const encrypted = this.encrypt(JSON.stringify(data));
    fs.writeFileSync(filePath, JSON.stringify(encrypted, null, 2), 'utf8');
  }

  private loadAllVaults(): void {
    if (!fs.existsSync(this.vaultBaseDir)) {
      return;
    }
    try {
      const entries = fs.readdirSync(this.vaultBaseDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const profileId = entry.name;
          const vaultPath = this.getVaultFilePath(profileId);
          if (fs.existsSync(vaultPath)) {
            this.loadProfileVault(profileId, vaultPath);
          }
        }
      }
    } catch (error: unknown) {
      logger.warn('[AgentCredentialGrantService] Failed to load credential vaults', error);
    }
  }

  private loadProfileVault(profileId: string, vaultPath: string): void {
    try {
      const content = fs.readFileSync(vaultPath, 'utf8');
      const payload = JSON.parse(content) as EncryptedVaultPayload;
      const decrypted = this.decrypt(payload);
      const data = JSON.parse(decrypted) as VaultDecryptedData;

      for (const grant of data.grants) {
        this.inMemoryGrants.set(grant.id, grant);
        this.tokenToGrantId.set(grant.ephemeralToken, grant.id);
        const secret = data.secrets[grant.id];
        if (secret) {
          this.inMemorySecrets.set(grant.id, secret);
        }
      }
    } catch (error: unknown) {
      logger.warn(`[AgentCredentialGrantService] Failed to decrypt vault for profile ${profileId}`, error);
    }
  }

  private resolveProviderEnvName(providerId: string, explicitEnv?: string): string {
    if (explicitEnv && explicitEnv.trim().length > 0) {
      return explicitEnv.trim();
    }
    const catalogEntry = UNIVERSAL_PROVIDER_CATALOG.find(
      (entry) => entry.id.toLowerCase() === providerId.toLowerCase(),
    );
    if (catalogEntry?.envKey) {
      return catalogEntry.envKey;
    }
    return `${providerId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`;
  }

  public async issueGrant(input: CreateAgentCredentialGrantInput): Promise<AgentCredentialGrant> {
    if (!input.profileId || !input.providerId || !input.rawSecret) {
      throw new Error('Missing required grant parameters: profileId, providerId, rawSecret.');
    }

    const isOwner = this.actorRegistry
      ? isOwnerRole(this.actorRegistry.getActorById(input.profileId)?.role, 'actor')
      : false;
    const isExplicitlyApproved = input.approvalGranted === true;

    if (!isOwner && !isExplicitlyApproved) {
      const actorRole = this.actorRegistry
        ? this.actorRegistry.getActorById(input.profileId)?.role ?? 'member'
        : 'member';
      const decision = AccessDecisionPolicy.evaluate({
        actor: {
          actorId: input.profileId,
          surface: 'external-agent-gateway',
          platformActorRef: input.profileId,
          displayName: input.profileId,
          kind: 'peer-agent',
          role: actorRole,
          permissions: [],
          status: 'active',
          createdAt: this.now().toISOString(),
          updatedAt: this.now().toISOString(),
        },
        bundle: null,
        action: `credential-grant:${input.providerId}`,
        currentTimeIso: this.now().toISOString(),
      });

      if (decision.decision !== 'allow') {
        throw new Error(
          `Permission denied: Credential grant requires owner approval (decision: ${decision.decision}, reason: ${decision.reason}).`,
        );
      }
    }

    const providerEnvName = this.resolveProviderEnvName(input.providerId, input.providerEnvName);
    const grantId = `grant-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    const ephemeralToken = `zav_grant_${crypto.randomBytes(24).toString('hex')}`;
    const ttlMs = input.ttlMs ?? DEFAULT_TTL_MS;
    const createdAt = this.now().toISOString();
    const expiresAt = new Date(this.now().getTime() + ttlMs).toISOString();

    const grant: AgentCredentialGrant = {
      id: grantId,
      profileId: input.profileId,
      providerId: input.providerId,
      providerEnvName,
      scope: input.scope ?? 'llm_inference',
      status: 'active',
      createdAt,
      expiresAt,
      ttlMs,
      spendCeilingUsdPerDay: input.spendCeilingUsdPerDay,
      spendUsedUsdToday: 0,
      revocationReason: null,
      grantedBy: input.grantedBy ?? 'owner',
      ephemeralToken,
    };

    this.inMemoryGrants.set(grantId, grant);
    this.inMemorySecrets.set(grantId, input.rawSecret);
    this.tokenToGrantId.set(ephemeralToken, grantId);

    this.persistProfileVault(input.profileId);
    return grant;
  }

  public getGrant(grantId: string): AgentCredentialGrant | null {
    const grant = this.inMemoryGrants.get(grantId);
    if (!grant) {
      return null;
    }
    if (grant.status === 'active' && !isGrantActive(grant, this.now())) {
      const expiredGrant: AgentCredentialGrant = {
        ...grant,
        status: 'expired',
        revocationReason: 'Grant TTL has elapsed.',
      };
      this.inMemoryGrants.set(grantId, expiredGrant);
      return expiredGrant;
    }
    return grant;
  }

  public getGrantByToken(token: string): AgentCredentialGrant | null {
    const grantId = this.tokenToGrantId.get(token);
    if (!grantId) {
      return null;
    }
    return this.getGrant(grantId);
  }

  public getDecryptedSecretForToken(token: string): string | null {
    const grant = this.getGrantByToken(token);
    if (!grant || !isGrantActive(grant, this.now())) {
      return null;
    }
    return this.inMemorySecrets.get(grant.id) ?? null;
  }

  public revokeGrant(grantId: string, reason = 'Revoked by owner or killswitch.'): boolean {
    const grant = this.inMemoryGrants.get(grantId);
    if (!grant) {
      return false;
    }

    const updated: AgentCredentialGrant = {
      ...grant,
      status: 'revoked',
      revocationReason: reason,
    };
    this.inMemoryGrants.set(grantId, updated);
    this.inMemorySecrets.delete(grantId);

    this.persistProfileVault(grant.profileId);
    return true;
  }

  public revokeAllForProfile(profileId: string, reason = 'Profile credentials revoked.'): number {
    let count = 0;
    for (const grant of this.inMemoryGrants.values()) {
      if (grant.profileId === profileId && grant.status === 'active') {
        this.revokeGrant(grant.id, reason);
        count += 1;
      }
    }
    return count;
  }

  public recordSpend(
    grantId: string,
    amountUsd: number,
  ): { grant: AgentCredentialGrant; ceilingExceeded: boolean } {
    const grant = this.getGrant(grantId);
    if (!grant) {
      throw new Error(`Grant with id ${grantId} not found.`);
    }

    const updatedSpend = (grant.spendUsedUsdToday ?? 0) + Math.max(0, amountUsd);
    const ceilingExceeded =
      typeof grant.spendCeilingUsdPerDay === 'number' &&
      updatedSpend >= grant.spendCeilingUsdPerDay;

    const updated: AgentCredentialGrant = {
      ...grant,
      spendUsedUsdToday: updatedSpend,
      status: ceilingExceeded ? 'expired' : grant.status,
      revocationReason: ceilingExceeded ? 'Daily spend ceiling exceeded.' : grant.revocationReason,
    };

    this.inMemoryGrants.set(grantId, updated);
    if (ceilingExceeded) {
      this.inMemorySecrets.delete(grantId);
    }

    this.persistProfileVault(grant.profileId);
    return { grant: updated, ceilingExceeded };
  }

  public listGrants(profileId?: string): AgentCredentialGrant[] {
    const result: AgentCredentialGrant[] = [];
    for (const grant of this.inMemoryGrants.values()) {
      if (!profileId || grant.profileId === profileId) {
        result.push(this.getGrant(grant.id) ?? grant);
      }
    }
    return result;
  }
}
