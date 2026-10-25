import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import type {
  SparkDefinition,
  CreateSparkInput,
  UpdateSparkInput,
} from '../../contracts/SparkContracts.js';
import type { AgentPeerDescriptor } from '../../../ecosystem/application/contracts/AgentSwarmMeshContract.js';

export interface SparkRegistryServiceOptions {
  readonly storageRoot?: string;
}

export class SparkRegistryService {
  private readonly storageRoot: string;
  private sparks = new Map<string, SparkDefinition>();
  private initialized = false;

  constructor(options?: SparkRegistryServiceOptions) {
    this.storageRoot = options?.storageRoot ?? path.resolve(os.homedir(), '.zavorth', 'sparks');
  }

  public getStorageRoot(): string {
    return this.storageRoot;
  }

  public listSparks(): readonly SparkDefinition[] {
    this.ensureInitialized();
    return Array.from(this.sparks.values());
  }

  public getSpark(id: string): SparkDefinition | null {
    this.ensureInitialized();
    const cleanId = this.sanitizeId(id);
    return this.sparks.get(cleanId) ?? null;
  }

  public createSpark(input: CreateSparkInput): SparkDefinition {
    this.ensureInitialized();
    const cleanId = this.sanitizeId(input.id || input.name);

    if (!cleanId) {
      throw new Error('Spark identifier could not be derived from input.');
    }

    if (this.sparks.has(cleanId)) {
      throw new Error(`Spark with identifier "${cleanId}" already exists.`);
    }

    const now = new Date().toISOString();
    const defaultSoul = `# SOUL of ${input.name}\n\nYou are ${input.name}, specialized in ${input.role}.\n\n## Messaging other agents\nWhen coordinating with peer Sparks or the central swarm, use direct semantic directives.`;

    const spark: SparkDefinition = {
      id: cleanId,
      name: input.name.trim(),
      role: input.role.trim(),
      avatar: input.avatar || 'sparkle',
      systemPrompt: (input.systemPrompt || defaultSoul).trim(),
      modelPreference: input.modelPreference ?? null,
      allowedTools: input.allowedTools ? [...input.allowedTools] : [],
      allowedDomains: input.allowedDomains ? [...input.allowedDomains] : [],
      isolationMode: input.isolationMode ?? 'direct',
      swarmEnabled: input.swarmEnabled ?? true,
      pricePerTaskSatoshis: input.pricePerTaskSatoshis ?? 100,
      maxConcurrency: input.maxConcurrency ?? 2,
      scheduleRoutines: input.scheduleRoutines ? [...input.scheduleRoutines] : [],
      metadata: input.metadata ? { ...input.metadata } : {},
      createdAt: now,
      updatedAt: now,
    };

    this.sparks.set(cleanId, spark);
    this.persistSpark(spark);
    return spark;
  }

  public updateSpark(id: string, input: UpdateSparkInput): SparkDefinition {
    this.ensureInitialized();
    const cleanId = this.sanitizeId(id);
    const existing = this.sparks.get(cleanId);

    if (!existing) {
      throw new Error(`Spark "${cleanId}" does not exist.`);
    }

    const now = new Date().toISOString();
    const updated: SparkDefinition = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      role: input.role !== undefined ? input.role.trim() : existing.role,
      avatar: input.avatar !== undefined ? input.avatar : existing.avatar,
      systemPrompt: input.systemPrompt !== undefined ? input.systemPrompt.trim() : existing.systemPrompt,
      modelPreference: input.modelPreference !== undefined ? input.modelPreference : existing.modelPreference,
      allowedTools: input.allowedTools !== undefined ? [...input.allowedTools] : existing.allowedTools,
      allowedDomains: input.allowedDomains !== undefined ? [...input.allowedDomains] : existing.allowedDomains,
      isolationMode: input.isolationMode !== undefined ? input.isolationMode : existing.isolationMode,
      swarmEnabled: input.swarmEnabled !== undefined ? input.swarmEnabled : existing.swarmEnabled,
      pricePerTaskSatoshis: input.pricePerTaskSatoshis !== undefined ? input.pricePerTaskSatoshis : existing.pricePerTaskSatoshis,
      maxConcurrency: input.maxConcurrency !== undefined ? input.maxConcurrency : existing.maxConcurrency,
      scheduleRoutines: input.scheduleRoutines !== undefined ? [...input.scheduleRoutines] : existing.scheduleRoutines,
      metadata: input.metadata !== undefined ? { ...input.metadata } : existing.metadata,
      updatedAt: now,
    };

    this.sparks.set(cleanId, updated);
    this.persistSpark(updated);
    return updated;
  }

  public deleteSpark(id: string): boolean {
    this.ensureInitialized();
    const cleanId = this.sanitizeId(id);
    const existed = this.sparks.delete(cleanId);

    if (existed) {
      const sparkDir = path.join(this.storageRoot, cleanId);
      if (fs.existsSync(sparkDir)) {
        try {
          fs.rmSync(sparkDir, { recursive: true, force: true });
        } catch {
          // Degrade gracefully if locked
        }
      }
    }

    return existed;
  }

  public toggleSwarm(id: string): SparkDefinition | null {
    const existing = this.getSpark(id);
    if (!existing) return null;
    return this.updateSpark(id, { swarmEnabled: !existing.swarmEnabled });
  }

  public toPeerDescriptor(spark: SparkDefinition): AgentPeerDescriptor {
    return this.toAgentPeerDescriptor(spark);
  }

  public resolveMention(rawText: string): { spark: SparkDefinition; strippedPrompt: string } | null {
    const trimmed = rawText.trim();
    const match = trimmed.match(/^@([a-zA-Z0-9_-]+):?(?:\s+([\s\S]*))?$/);
    if (!match || !match[1]) {
      return null;
    }
    const targetId = this.sanitizeId(match[1]);
    const spark = this.getSpark(targetId);
    if (!spark) {
      return null;
    }
    let strippedPrompt = (match[2] ?? '').trim();
    if (strippedPrompt.startsWith(':')) {
      strippedPrompt = strippedPrompt.slice(1).trim();
    }
    return {
      spark,
      strippedPrompt,
    };
  }

  public toAgentPeerDescriptor(spark: SparkDefinition): AgentPeerDescriptor {
    return {
      agentId: spark.id,
      name: spark.name,
      endpoint: `local://sparks/${spark.id}`,
      capabilities: [spark.role, ...(spark.allowedTools ?? []), ...(spark.allowedDomains ?? [])],
      pricePerTaskSatoshis: spark.pricePerTaskSatoshis,
      maxConcurrency: spark.maxConcurrency,
      reputationScore: 100,
      status: spark.swarmEnabled ? 'available' : 'offline',
    };
  }

  public toSwarmPeers(): readonly AgentPeerDescriptor[] {
    return this.listSparks()
      .filter((s) => s.swarmEnabled)
      .map((s) => this.toAgentPeerDescriptor(s));
  }

  private sanitizeId(raw: string): string {
    return raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  private ensureInitialized(): void {
    if (this.initialized) return;

    if (!fs.existsSync(this.storageRoot)) {
      try {
        fs.mkdirSync(this.storageRoot, { recursive: true });
      } catch {
        this.initialized = true;
        return;
      }
    }

    try {
      const entries = fs.readdirSync(this.storageRoot, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const sparkJsonPath = path.join(this.storageRoot, entry.name, 'spark.json');
        if (fs.existsSync(sparkJsonPath)) {
          try {
            const raw = fs.readFileSync(sparkJsonPath, 'utf8');
            const data = JSON.parse(raw) as SparkDefinition;
            this.sparks.set(data.id, data);
          } catch {
            // Ignore corrupted json
          }
        }
      }
    } catch {
      // Degrade gracefully
    }

    this.initialized = true;

    // Seed smart default Sparks if empty
    if (this.sparks.size === 0) {
      this.seedDefaultSparks();
    }
  }

  private seedDefaultSparks(): void {
    this.createSpark({
      id: 'architect',
      name: 'System Architect',
      role: 'System Architecture & Engineering Design',
      avatar: 'sparkle',
      systemPrompt: 'You are the System Architect Spark. Design robust, agnostic and scalable solutions.',
      modelPreference: null,
      allowedTools: ['read_file', 'workspace.read', 'system_introspect'],
      swarmEnabled: true,
      pricePerTaskSatoshis: 150,
      maxConcurrency: 2,
    });

    this.createSpark({
      id: 'coder',
      name: 'Lead Coder',
      role: 'Clean Code Implementation & Refactoring',
      avatar: 'code',
      systemPrompt: 'You are the Lead Coder Spark. Implement clean, self-documenting and type-safe code.',
      modelPreference: null,
      allowedTools: ['read_file', 'write_file', 'edit_file', 'run_command'],
      swarmEnabled: true,
      pricePerTaskSatoshis: 100,
      maxConcurrency: 3,
    });
  }

  private persistSpark(spark: SparkDefinition): void {
    const sparkDir = path.join(this.storageRoot, spark.id);
    if (!fs.existsSync(sparkDir)) {
      fs.mkdirSync(sparkDir, { recursive: true });
    }

    // 1. spark.json
    const sparkJsonPath = path.join(sparkDir, 'spark.json');
    fs.writeFileSync(sparkJsonPath, JSON.stringify(spark, null, 2), 'utf8');

    // 2. SOUL.md
    const soulPath = path.join(sparkDir, 'SOUL.md');
    fs.writeFileSync(soulPath, spark.systemPrompt, 'utf8');

    // 3. routines.json
    const routinesPath = path.join(sparkDir, 'routines.json');
    fs.writeFileSync(routinesPath, JSON.stringify(spark.scheduleRoutines, null, 2), 'utf8');
  }
}
