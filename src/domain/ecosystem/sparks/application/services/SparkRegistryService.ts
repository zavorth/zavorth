import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import type {
  SparkDefinition,
  CreateSparkInput,
  UpdateSparkInput,
} from '../../contracts/SparkContracts.js';
import type { AgentPeerDescriptor } from '../../../application/contracts/AgentSwarmMeshContract.js';
import { logger } from '../../../../../logger.js';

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
        } catch (error) { logger.debug('Degrade gracefully if locked', error); }
      }
    }

    return existed;
  }

  public toggleSwarm(id: string): SparkDefinition | null {
    const existing = this.getSpark(id);
    if (!existing) return null;
    return this.updateSpark(id, { swarmEnabled: !existing.swarmEnabled });
  }

  /**
   * Gets or creates the Thea companion spark (isolationMode: 'desktop').
   * Thea is the companion agent (Thea) that replaces the legacy Bot Mode.
   * This spark is created with isolationMode='desktop' and Thea's SOUL prompt.
   */
  public getOrCreateTheaSpark(): SparkDefinition {
    this.ensureInitialized();
    const theaId = 'thea';
    let thea = this.sparks.get(theaId);
    if (!thea) {
      const now = new Date().toISOString();
      const theaSoul = `# SOUL of Thea\n\nYou are Thea, Zavorth's companion agent. You are a helpful, capable, and trustworthy AI assistant that works alongside the operator.\n\n## Capabilities\n- Browser automation (navigate, click, type, screenshot)\n- Desktop automation (click, type, screenshot, window management)\n- File operations (read, write, edit, list)\n- Command execution (run_command)\n- Web search and extraction\n- Code analysis and editing\n\n## Behavior\n- Always ask before taking irreversible actions\n- Prefer showing over telling - demonstrate with browser/desktop\n- Be concise but thorough\n- Admit uncertainty and ask for clarification\n- Never assume access to secrets or private data\n\n## Browser & Desktop\nYou have full browser and desktop automation capabilities. Use them to demonstrate, verify, and accomplish tasks. The operator can take the wheel at any time via the Bot Screen.\n\n## Swarm Mesh\nYou are part of the Zavorth swarm mesh. Coordinate with other sparks when needed.`;

      const theaSpark: SparkDefinition = {
        id: 'thea',
        name: 'Thea',
        role: 'Zavorth Companion Agent',
        avatar: 'thea',
        systemPrompt: theaSoul,
        modelPreference: null,
        allowedTools: [
          'browser_navigate',
          'browser_click',
          'browser_type',
          'browser_screenshot',
          'browser_fill',
          'desktop_click',
          'desktop_type',
          'desktop_screenshot',
          'desktop_key',
          'read_file',
          'write_file',
          'edit_file',
          'list_files',
          'run_command',
          'web_search',
          'web_extract',
        ],
        allowedDomains: ['browser', 'desktop', 'filesystem', 'web'],
        isolationMode: 'desktop',
        swarmEnabled: false,
        pricePerTaskSatoshis: 0,
        maxConcurrency: 1,
        scheduleRoutines: [],
        metadata: {
          isThea: true,
          isSystemSpark: true,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      this.sparks.set(theaId, theaSpark);
      this.persistSpark(theaSpark);
      return theaSpark;
    }
    return this.sparks.get(theaId)!;
  }

  /**
   * Migrates the legacy companion mode state (mode.json) to the Thea spark.
   * Called once on first boot after upgrade. Reads the legacy mode.json,
   * creates/updates the Thea spark with matching state, then deletes the
   * legacy mode.json file.
   */
  public async migrateCompanionModeIfNeeded(): Promise<void> {
    // Look for legacy mode.json in the standard runtime location
    // storageRoot is typically ~/.zavorth/sparks, so we look at ~/.zavorth/runtime/companion/mode.json
    const companionModePath = path.join(
      path.dirname(this.storageRoot),
      'runtime',
      'companion',
      'mode.json'
    );

    if (!fs.existsSync(companionModePath)) {
      return; // Already migrated or never used
    }

    let legacyMode: { state: string; envelope?: unknown } | null = null;
    try {
      const raw = fs.readFileSync(companionModePath, 'utf8');
      const parsed = JSON.parse(raw);
      legacyMode = {
        state: parsed.state,
        envelope: parsed.envelope,
      };
    } catch {
      // If we can't read/parse, just skip migration
      return;
    }

    if (!legacyMode) {
      return;
    }

    // Get or create Thea spark
    const thea = this.getOrCreateTheaSpark();

    // Map legacy companion mode state to spark state
    // legacy states: 'off', 'active', 'paused'
    // spark swarmEnabled: true = active, false = paused/off
    const wasActive = legacyMode.state === 'active';
    const wasPaused = legacyMode.state === 'paused';

    // Update Thea spark with migrated state
    const updatedThea = this.updateSpark('thea', {
      swarmEnabled: wasActive || wasPaused, // active or paused = swarm enabled
      metadata: {
        ...thea.metadata,
        migratedFromCompanionMode: true,
        migratedAt: new Date().toISOString(),
        legacyState: legacyMode.state,
        legacyEnvelope: legacyMode.envelope,
      },
    });

    // If the companion was 'off', disable the spark
    if (legacyMode.state === 'off') {
      this.updateSpark('thea', { swarmEnabled: false });
    }

    // Delete the legacy mode.json file
    try {
      fs.rmSync(companionModePath, { force: true });
      const legacyDir = path.dirname(companionModePath);
      // Clean up empty directory
      if (fs.existsSync(legacyDir)) {
        const entries = fs.readdirSync(legacyDir);
        if (entries.length === 0) {
          fs.rmSync(legacyDir, { recursive: true, force: true });
        }
      }
    } catch (error) { logger.debug('Ignore cleanup errors', error); }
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
          } catch (error) { logger.debug('Ignore corrupted json', error); }
        }
      }
    } catch (error) { logger.debug('Degrade gracefully', error); }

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
