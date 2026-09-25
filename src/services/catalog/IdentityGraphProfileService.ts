import crypto from 'node:crypto';

export type DecisionNodeType = 'trust_choice' | 'pinned_capability' | 'policy_rule' | 'persona_ref';
export type DecisionOrigin = 'org_base' | 'user_override' | 'social_persona';

export interface ProfileDecisionNode {
  readonly id: string;
  readonly type: DecisionNodeType;
  readonly key: string;
  readonly value: unknown;
  readonly origin: DecisionOrigin;
  readonly signerId?: string;
  readonly signature?: string;
  readonly version: number;
  readonly updatedAt: string;
}

export interface PersonaPackage {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  readonly curatedCapabilities: readonly string[];
  readonly policyRules: readonly Record<string, unknown>[];
  readonly signerId: string;
  readonly signature: string;
  revoked?: boolean;
  revocationReason?: string;
}

export interface ProfileGraphSnapshot {
  readonly snapshotId: string;
  readonly timestamp: string;
  readonly parentSnapshotId?: string;
  readonly nodes: readonly ProfileDecisionNode[];
  readonly personas: readonly PersonaPackage[];
  readonly digest: string;
}

export interface SemanticDriftReport {
  readonly inSync: boolean;
  readonly differingDecisionsCount: number;
  readonly divergences: readonly string[];
  readonly addedInTarget: readonly string[];
  readonly removedInTarget: readonly string[];
  readonly modifiedInTarget: readonly string[];
}

export interface OverrideReceipt {
  readonly receiptId: string;
  readonly nodeKey: string;
  readonly previousOrigin: DecisionOrigin;
  readonly newOrigin: DecisionOrigin;
  readonly timestamp: string;
}

export interface ExportedProfileBundle {
  readonly version: string;
  readonly snapshot?: ProfileGraphSnapshot;
  readonly checksum: string;
  readonly encrypted?: {
    readonly algorithm: 'aes-256-gcm';
    readonly ciphertext: string;
    readonly authTag: string;
    readonly iv: string;
    readonly salt: string;
  };
}

export interface IdentityGraphProfileOptions {
  readonly maxSnapshots?: number;
  readonly trustedPublicKeys?: Record<string, string>;
}

export class IdentityGraphProfileService {
  private nodes = new Map<string, ProfileDecisionNode>();
  private personas = new Map<string, PersonaPackage>();
  private snapshots: ProfileGraphSnapshot[] = [];
  private readonly maxSnapshots: number;
  private readonly trustedPublicKeys: Record<string, string>;
  private readonly overrideReceipts: OverrideReceipt[] = [];

  constructor(options: IdentityGraphProfileOptions = {}) {
    this.maxSnapshots = options.maxSnapshots ?? 4;
    this.trustedPublicKeys = options.trustedPublicKeys ?? {};
  }

  public setDecisionNode(node: Omit<ProfileDecisionNode, 'updatedAt' | 'version'>): {
    readonly node: ProfileDecisionNode;
    readonly overrideReceipt?: OverrideReceipt;
  } {
    const existing = this.nodes.get(node.key);
    let overrideReceipt: OverrideReceipt | undefined;

    if (existing && existing.origin !== node.origin) {
      overrideReceipt = {
        receiptId: `rcpt-ovr-${crypto.randomUUID()}`,
        nodeKey: node.key,
        previousOrigin: existing.origin,
        newOrigin: node.origin,
        timestamp: new Date().toISOString(),
      };
      this.overrideReceipts.push(overrideReceipt);
    }

    const version = existing ? existing.version + 1 : 1;
    const resolvedNode: ProfileDecisionNode = {
      ...node,
      version,
      updatedAt: new Date().toISOString(),
    };

    this.nodes.set(node.key, resolvedNode);
    return { node: resolvedNode, overrideReceipt };
  }

  public getNode(key: string): ProfileDecisionNode | null {
    return this.nodes.get(key) ?? null;
  }

  public listNodes(): readonly ProfileDecisionNode[] {
    return Array.from(this.nodes.values());
  }

  public registerPersona(persona: PersonaPackage): void {
    if (!persona.signature || persona.signature.trim() === '') {
      throw new Error(`Persona "${persona.id}" rejected: detached signature is required.`);
    }
    this.personas.set(persona.id, { ...persona });
  }

  public revokePersona(personaId: string, reason: string): void {
    const persona = this.personas.get(personaId);
    if (!persona) {
      throw new Error(`Cannot revoke unknown persona "${personaId}".`);
    }
    persona.revoked = true;
    persona.revocationReason = reason;
  }

  public getEffectivePersona(personaId: string): PersonaPackage | null {
    const persona = this.personas.get(personaId);
    if (!persona) return null;
    if (persona.revoked) {
      throw new Error(
        `Persona "${personaId}" is revoked and cannot be activated: ${persona.revocationReason || 'Revoked by authority'}`,
      );
    }
    return persona;
  }

  public createSnapshot(): ProfileGraphSnapshot {
    const nodesList = Array.from(this.nodes.values());
    const personasList = Array.from(this.personas.values());

    const content = JSON.stringify({ nodes: nodesList, personas: personasList });
    const digest = crypto.createHash('sha256').update(content).digest('hex');

    const parent = this.snapshots[this.snapshots.length - 1];
    const snapshot: ProfileGraphSnapshot = {
      snapshotId: `snap-${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
      parentSnapshotId: parent?.snapshotId,
      nodes: nodesList,
      personas: personasList,
      digest,
    };

    this.snapshots.push(snapshot);
    if (this.snapshots.length > this.maxSnapshots) {
      this.snapshots.shift();
    }

    return snapshot;
  }

  public rollbackToSnapshot(snapshotId: string): void {
    const target = this.snapshots.find((s) => s.snapshotId === snapshotId);
    if (!target) {
      throw new Error(`Snapshot "${snapshotId}" not found in history.`);
    }

    this.nodes.clear();
    for (const node of target.nodes) {
      this.nodes.set(node.key, node);
    }

    this.personas.clear();
    for (const persona of target.personas) {
      this.personas.set(persona.id, persona);
    }
  }

  public computeSemanticDrift(targetNodes: readonly ProfileDecisionNode[]): SemanticDriftReport {
    const targetMap = new Map(targetNodes.map((n) => [n.key, n]));
    const divergences: string[] = [];
    const addedInTarget: string[] = [];
    const removedInTarget: string[] = [];
    const modifiedInTarget: string[] = [];

    for (const [key, current] of this.nodes.entries()) {
      const target = targetMap.get(key);
      if (!target) {
        removedInTarget.push(key);
        divergences.push(`Target machine missing local decision "${key}" (${current.type})`);
      } else {
        const valCur = JSON.stringify(current.value);
        const valTar = JSON.stringify(target.value);
        if (valCur !== valTar || current.origin !== target.origin) {
          modifiedInTarget.push(key);
          divergences.push(
            `Decision "${key}" diverges: local (${current.origin}) vs target (${target.origin})`,
          );
        }
      }
    }

    for (const [key, target] of targetMap.entries()) {
      if (!this.nodes.has(key)) {
        addedInTarget.push(key);
        divergences.push(`Target machine contains new decision "${key}" (${target.type})`);
      }
    }

    return {
      inSync: divergences.length === 0,
      differingDecisionsCount: divergences.length,
      divergences,
      addedInTarget,
      removedInTarget,
      modifiedInTarget,
    };
  }

  public syncFromRemoteGraph(
    incomingNodes: readonly ProfileDecisionNode[],
    options?: { readonly verifySignatures?: boolean; readonly trustedKeys?: Record<string, string> },
  ): {
    readonly appliedCount: number;
    readonly snapshotCreated: string;
    readonly rejectedSignaturesCount: number;
    readonly rejections: readonly { readonly key: string; readonly reason: string }[];
  } {
    const snapshotBefore = this.createSnapshot();
    const trustedKeys = { ...this.trustedPublicKeys, ...options?.trustedKeys };
    let appliedCount = 0;
    let rejectedSignaturesCount = 0;
    const rejections: { readonly key: string; readonly reason: string }[] = [];

    for (const incoming of incomingNodes) {
      if (options?.verifySignatures) {
        if (!incoming.signerId || !incoming.signature) {
          rejections.push({
            key: incoming.key,
            reason: 'Unsigned node rejected: verifySignatures is enabled and requires signerId + signature.',
          });
          continue;
        }
        const expectedKey = trustedKeys[incoming.signerId];
        if (!expectedKey) {
          rejections.push({
            key: incoming.key,
            reason: `Unverifiable node rejected: no registered verification key for signer "${incoming.signerId}".`,
          });
          continue;
        }
        const dataToVerify = `${incoming.id}:${incoming.key}:${JSON.stringify(incoming.value)}:${incoming.version}`;
        if (!this.verifyNodeSignature(dataToVerify, incoming.signature, expectedKey)) {
          rejectedSignaturesCount += 1;
          rejections.push({ key: incoming.key, reason: 'Invalid signature: content does not match signer proof.' });
          continue;
        }
      } else if (incoming.signerId && incoming.signature) {
        const expectedKey = trustedKeys[incoming.signerId];
        if (expectedKey) {
          const dataToVerify = `${incoming.id}:${incoming.key}:${JSON.stringify(incoming.value)}:${incoming.version}`;
          if (!this.verifyNodeSignature(dataToVerify, incoming.signature, expectedKey)) {
            rejectedSignaturesCount += 1;
            rejections.push({ key: incoming.key, reason: 'Invalid signature: content does not match signer proof.' });
            continue;
          }
        }
      }

      const current = this.nodes.get(incoming.key);
      if (!current || incoming.version >= current.version) {
        this.nodes.set(incoming.key, incoming);
        appliedCount += 1;
      }
    }

    return {
      appliedCount,
      snapshotCreated: snapshotBefore.snapshotId,
      rejectedSignaturesCount,
      rejections,
    };
  }

  public exportProfileBundle(options?: { readonly passphrase?: string }): ExportedProfileBundle {
    const snapshot = this.createSnapshot();
    const payload = JSON.stringify(snapshot);

    if (options?.passphrase && options.passphrase.trim() !== '') {
      const salt = crypto.randomBytes(16);
      const key = crypto.pbkdf2Sync(options.passphrase, salt, 100_000, 32, 'sha256');
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const ciphertext = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]).toString('base64');
      const authTag = cipher.getAuthTag().toString('hex');
      const checksum = crypto.createHash('sha256').update(ciphertext).digest('hex');

      return {
        version: 'zavorth.identity-profile.v1',
        checksum,
        encrypted: {
          algorithm: 'aes-256-gcm',
          ciphertext,
          authTag,
          iv: iv.toString('hex'),
          salt: salt.toString('hex'),
        },
      };
    }

    const checksum = crypto.createHash('sha256').update(payload).digest('hex');
    return {
      version: 'zavorth.identity-profile.v1',
      snapshot,
      checksum,
    };
  }

  public importProfileBundle(
    bundle: ExportedProfileBundle,
    options?: { readonly passphrase?: string },
  ): void {
    let targetSnapshot: ProfileGraphSnapshot;

    if (bundle.encrypted) {
      const calculatedChecksum = crypto.createHash('sha256').update(bundle.encrypted.ciphertext).digest('hex');
      if (calculatedChecksum !== bundle.checksum) {
        throw new Error('Profile bundle checksum verification failed: corrupted or tampered bundle.');
      }

      if (!options?.passphrase || options.passphrase.trim() === '') {
        throw new Error('Encrypted profile bundle requires a passphrase for decryption.');
      }

      try {
        const salt = Buffer.from(bundle.encrypted.salt, 'hex');
        const key = crypto.pbkdf2Sync(options.passphrase, salt, 100_000, 32, 'sha256');
        const iv = Buffer.from(bundle.encrypted.iv, 'hex');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(Buffer.from(bundle.encrypted.authTag, 'hex'));
        const decryptedPayload = Buffer.concat([
          decipher.update(Buffer.from(bundle.encrypted.ciphertext, 'base64')),
          decipher.final(),
        ]).toString('utf8');

        targetSnapshot = JSON.parse(decryptedPayload) as ProfileGraphSnapshot;
      } catch (err: unknown) {
        throw new Error(`Profile bundle decryption failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else {
      if (!bundle.snapshot) {
        throw new Error('Invalid profile bundle: missing snapshot payload.');
      }
      const calculated = crypto.createHash('sha256').update(JSON.stringify(bundle.snapshot)).digest('hex');
      if (calculated !== bundle.checksum) {
        throw new Error('Profile bundle checksum verification failed: corrupted or tampered bundle.');
      }
      targetSnapshot = bundle.snapshot;
    }

    this.nodes.clear();
    for (const node of targetSnapshot.nodes) {
      this.nodes.set(node.key, node);
    }

    this.personas.clear();
    for (const persona of targetSnapshot.personas) {
      this.personas.set(persona.id, persona);
    }
  }

  public signNode(node: ProfileDecisionNode, secretOrPrivateKey: string): ProfileDecisionNode {
    const dataToSign = `${node.id}:${node.key}:${JSON.stringify(node.value)}:${node.version}`;
    let signature: string;
    if (secretOrPrivateKey.includes('-----BEGIN PRIVATE KEY-----')) {
      const sign = crypto.createSign('SHA256');
      sign.update(dataToSign);
      sign.end();
      signature = sign.sign(secretOrPrivateKey).toString('hex');
    } else {
      signature = crypto.createHmac('sha256', secretOrPrivateKey).update(dataToSign).digest('hex');
    }
    return { ...node, signature };
  }

  public listSnapshots(): readonly ProfileGraphSnapshot[] {
    return [...this.snapshots];
  }

  public listOverrideReceipts(): readonly OverrideReceipt[] {
    return [...this.overrideReceipts];
  }

  private verifyNodeSignature(data: string, signature: string, keyOrSecret: string): boolean {
    try {
      if (keyOrSecret.includes('-----BEGIN PUBLIC KEY-----')) {
        const verify = crypto.createVerify('SHA256');
        verify.update(data);
        verify.end();
        return verify.verify(keyOrSecret, Buffer.from(signature, 'hex'));
      }
      const hmac = crypto.createHmac('sha256', keyOrSecret).update(data).digest('hex');
      return crypto.timingSafeEqual(Buffer.from(signature, 'utf8'), Buffer.from(hmac, 'utf8'));
    } catch {
      return false;
    }
  }
}
