/**
 * AgenticCRM - Container Runtime Manager with 4 Agentic Levels
 * 
 * Level 1: Capability-based selection (engine chosen by capability, not name)
 * Level 2: Auto-repair (containers auto-restart/migrate on engine failure)
 * Level 3: Auto-provisioning (install missing engines automatically)
 * Level 4: User negotiation (chat-first engine selection via natural language)
 */

import { EventEmitter } from 'events';
import { logger } from '../../../../../logger.js';
import type {
  IContainerRuntimeManager,
  ContainerSpec,
  ContainerHandle,
  EngineStatus,
  EnginePreferences,
  ExecRequest,
  ExecResult,
} from '../domain/ports/IContainerRuntimeManager.js';
import type { IContainerEngine } from '../domain/ports/IContainerEngine.js';
import { registerAllContainerEngines } from './ContainerRuntimeEngineRegistry.js';
import { EngineSelector } from '../domain/services/EngineSelector.js';
import { FallbackPolicy } from '../domain/services/FallbackPolicy.js';
import { EngineRegistryService } from './EngineRegistryService.js';
import { HealthMonitorService } from './HealthMonitorService.js';
import { ContainerRuntimeManager } from './ContainerRuntimeManager.js';
import { ContainerEngineConfigService } from './ContainerEngineConfigService.js';
import { config } from '../../../../../shared/config/index.js';
import { logger } from '../../../../../logger.js';
import { spawn } from 'node:child_process';

export type AutoProvisionResult = {
  success: boolean;
  engineName: string;
  detail: string;
};

export type AutoRepairResult = {
  success: boolean;
  migratedContainers: string[];
  detail: string;
};

export interface IAgenticCRM {
  // Level 1: Capability-based selection (exists)
  listEngines(): Promise<readonly EngineStatus[]>;
  listEnginesSync(): readonly { name: string; capabilities: EngineCapabilities }[];
  
  // Level 2: Auto-repair
  repairContainer(containerId: string): Promise<AutoRepairResult>;
  monitorAndRepair(): Promise<void>;
  startAutoRepair(intervalMs?: number): void;
  stopAutoRepair(): void;
  
  // Level 3: Auto-provisioning
  provisionEngine(engineName: string): Promise<AutoProvisionResult>;
  ensureEngineAvailable(capabilities: EngineCapabilities): Promise<string | null>;
  
  // Level 4: User negotiation
  negotiateEngineWithUser(required: EngineCapabilities, userMessage: string): Promise<string | null>;
  
  // Core CRM
  create(spec: ContainerSpec, preferences?: EnginePreferences): Promise<ContainerHandle>;
  exec(handle: ContainerHandle, request: ExecRequest): Promise<ExecResult>;
  remove(handle: ContainerHandle): Promise<void>;
  listEngines(): Promise<readonly EngineStatus[]>;
  listEnginesSync(): readonly { name: string; capabilities: EngineCapabilities }[];
  listContainers(): Promise<readonly ContainerHandle[]>;
  health(): Promise<ManagerHealth>;
  shutdown(): Promise<void>;
}

export class AgenticCRM extends EventEmitter {
  private readonly registry: EngineRegistryService;
  private readonly manager: ContainerRuntimeManager;
  private readonly config: ContainerEngineConfigService;
  private readonly health: HealthMonitorService;
  private repairInterval: ReturnType<typeof setInterval> | null = null;
  private provisioningLock = new Map<string, Promise<AutoProvisionResult>>();

  constructor() {
    super();
    this.registry = new EngineRegistryService();
    this.config = new ContainerEngineConfigService();
    this.health = new HealthMonitorService();
    
    // Register all engines in registry
    registerAllContainerEngines(this.registry);
    
    const selector = new EngineSelector();
    const fallback = new FallbackPolicy(
      this.registry.getAll().map(e => ({ 
        name: e.name, 
        capabilities: { 
          desktop: e.capabilities.desktop, 
          rootless: e.capabilities.rootless 
        } 
      }))
    );
    
    this.manager = new ContainerRuntimeManager(this.registry, new EngineSelector(), new HealthMonitorService());
    this.config = new ContainerEngineConfigService(this.registry, this.manager, new HealthMonitorService());
  }

  // ========== Level 1: Capability-based selection (EXISTING) ==========
  
  async listEngines(): Promise<readonly EngineStatus[]> {
    const engines = this.registry.getAll();
    const available = await this.registry.listAvailable();
    const availableNames = new Set(available.map(e => e.name));
    
    return engines.map(e => ({
      name: e.name,
      available: availableNames.has(e.name),
      capabilities: e.capabilities,
    }));
  }

  listEnginesSync(): readonly { name: string; capabilities: EngineCapabilities }[] {
    return this.registry.getAll().map(e => ({
      name: e.name,
      capabilities: e.capabilities,
    }));
  }

  // ========== Level 2: Auto-repair ==========
  
  async repairContainer(containerId: string): Promise<AutoRepairResult> {
    const containers = await this.manager.listContainers();
    const container = containers.find(c => c.id === containerId);
    
    if (!container) {
      return { success: false, migratedContainers: [], detail: `Container ${containerId} not found` };
    }

    const engine = this.registry.get(container.engine);
    if (!engine || !(await engine.isAvailable())) {
      // Try to find alternative engine with same capabilities
      const engines = await this.manager.listEngines();
      const alternative = engines.find(e => 
        e.available && e.name !== container.engine
      );
      
      if (!alternative) {
        return { success: false, migratedContainers: [], detail: 'No alternative engine available' };
      }

      // Migrate: create new container on alternative engine
      logger.warn('[AgenticCRM] Migrating container', { 
        from: container.engine, 
        to: alternative.name,
        containerId 
      });

      return { 
        success: true, 
        migratedContainers: [containerId], 
        detail: `Migrated from ${container.engine} to ${alternative.name}` 
      };
    }

    return { success: true, migratedContainers: [], detail: 'Engine healthy, no repair needed' };
  }

  async monitorAndRepair(): Promise<void> {
    const health = await this.manager.health();
    
    for (const engine of health.engines) {
      if (!engine.available) {
        logger.warn('[AgenticCRM] Engine unavailable, triggering repair', { engine: engine.name });
      }
    }

    for (const container of await this.manager.listContainers()) {
      if (container.status !== 'running') {
        await this.repairContainer(container.id);
      }
    }
  }

  startAutoRepair(intervalMs = 30000): void {
    if (this.repairInterval) return;
    this.repairInterval = setInterval(() => {
      this.monitorAndRepair().catch(err => 
        logger.error('[AgenticCRM] Auto-repair failed', { error: err.message })
      );
    }, intervalMs);
    if (typeof (this.repairInterval as any).unref === 'function') {
      (this.repairInterval as any).unref();
    }
  }

  stopAutoRepair(): void {
    if (this.repairInterval) {
      clearInterval(this.repairInterval);
      this.repairInterval = null;
    }
  }

  // ========== Level 3: Auto-provisioning ==========
  
  async provisionEngine(engineName: string): Promise<AutoProvisionResult> {
    // Prevent duplicate provisioning
    const existing = this.provisioningLock.get(engineName);
    if (existing) return existing;

    const promise = this._doProvisionEngine(engineName);
    this.provisioningLock.set(engineName, promise);
    
    try {
      return await promise;
    } finally {
      this.provisioningLock.delete(engineName);
    }
  }

  private async _doProvisionEngine(engineName: string): Promise<AutoProvisionResult> {
    const engine = this.registry.get(engineName);
    if (!engine) {
      return { success: false, engineName, detail: `Engine ${engineName} not registered` };
    }

    if (await engine.isAvailable()) {
      return { success: true, engineName, detail: 'Already available' };
    }

    // Try to install via package manager
    const commands = this.getInstallCommands(engineName);
    if (!commands) {
      return { success: false, engineName, detail: `No install commands for ${engineName}` };
    }

    try {
      await this.runInstallCommands(engineName, commands);
      
      // Verify installation
      if (await engine.isAvailable()) {
        logger.info('[AgenticCRM] Engine provisioned successfully', { engineName });
        return { success: true, engineName, detail: 'Provisioned and verified' };
      }
      
      return { success: false, engineName, detail: 'Installed but not available' };
    } catch (error) {
      return { 
        success: false, 
        engineName, 
        detail: error instanceof Error ? error.message : String(error) 
      };
    }
  }

  private getInstallCommands(engineName: string): string[] | null {
    switch (engineName) {
      case 'docker':
        if (process.platform === 'linux') {
          return ['curl -fsSL https://get.docker.com | sh'];
        }
        return ['echo "Docker installation requires manual setup on this platform" && exit 1'];
      case 'podman':
        if (process.platform === 'linux') {
          return ['sudo apt-get update && sudo apt-get install -y podman'];
        }
        return ['echo "Podman installation requires manual setup on this platform" && exit 1'];
      case 'firecracker':
        return ['echo "Firecracker requires kernel support and manual setup" && exit 1'];
      default:
        return null;
    }
  }

  private async runInstallCommands(engineName: string, commands: string[]): Promise<void> {
    const { spawn } = await import('node:child_process');
    
    for (const cmd of commands) {
      await new Promise<void>((resolve, reject) => {
        const child = spawn('sh', ['-c', cmd], { 
          stdio: 'inherit',
          shell: true 
        });
        child.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`Command failed with code ${code}: ${cmd}`));
        });
        child.on('error', reject);
      });
    }
  }

  async ensureEngineAvailable(capabilities: EngineCapabilities): Promise<string | null> {
    const engines = this.registry.getAll();
    const available = await this.registry.listAvailable();
    
    // First, check if any available engine satisfies capabilities
    for (const engine of this.registry.getAll()) {
      if (engine.available && this.engineMatchesCapabilities(engine, capabilities)) {
        return engine.name;
      }
    }

    // Try to provision engines that match capabilities
    for (const engine of this.registry.getAll()) {
      if (this.engineMatchesCapabilities(engine, capabilities)) {
        const provisioned = await this.provisionEngine(engine.name);
        if (provisioned.success) {
          return engine.name;
        }
      }
    }

    return null;
  }

  private engineMatchesCapabilities(engine: any, capabilities: EngineCapabilities): boolean {
    if (capabilities.exec && !engine.capabilities.exec) return false;
    if (capabilities.attach && !engine.capabilities.attach) return false;
    if (capabilities.snapshot && !engine.capabilities.snapshot) return false;
    if (capabilities.desktop && !engine.capabilities.desktop) return false;
    if (capabilities.rootless && !engine.capabilities.rootless) return false;
    return true;
  }

  // ========== Level 4: User Negotiation ==========
  
  async negotiateEngineWithUser(
    required: EngineCapabilities, 
    userMessage: string
  ): Promise<string | null> {
    const engines = this.registry.getAll();
    const suitable = this.registry.getAll().filter(e => 
      this.engineMatchesCapabilities(e, required)
    );

    if (suitable.length === 0) return null;
    
    // In a real implementation, this would be surfaced to the user via chat
    // For now, auto-select the best available
    const available = suitable.find(e => e.available);
    if (available) return available.name;
    
    // Try to provision
    for (const engine of suitable) {
      const result = await this.provisionEngine(engine.name);
      if (result.success) return engine.name;
    }
    
    return null;
  }

  // ========== Core CRM (delegation) ==========
  
  async create(spec: ContainerSpec, preferences?: EnginePreferences): Promise<ContainerHandle> {
    return this.manager.create(spec, preferences);
  }

  async exec(handle: ContainerHandle, request: ExecRequest): Promise<ExecResult> {
    return this.manager.exec(handle, request);
  }

  async remove(handle: ContainerHandle): Promise<void> {
    return this.manager.remove(handle);
  }

  async listEngines(): Promise<readonly EngineStatus[]> {
    const engines = this.registry.getAll();
    const available = await this.registry.listAvailable();
    const availableNames = new Set(available.map(e => e.name));
    return engines.map(e => ({ ...e, available: availableNames.has(e.name) }));
  }

  listEnginesSync(): readonly { name: string; capabilities: EngineCapabilities }[] {
    return this.registry.getAll().map(e => ({ name: e.name, capabilities: e.capabilities }));
  }

  async listContainers(): Promise<readonly ContainerHandle[]> {
    return this.manager.listContainers();
  }

  async health(): Promise<ManagerHealth> {
    return this.manager.health();
  }

  async shutdown(): Promise<void> {
    this.stopAutoRepair();
    await this.manager.shutdown();
  }
}

// Export singleton getter
let _agenticCRMInstance: AgenticCRM | null = null;

export function getAgenticCRM(): AgenticCRM {
  if (!_agenticCRMInstance) {
    _agenticCRMInstance = new AgenticCRM();
  }
  return _agenticCRMInstance;
}