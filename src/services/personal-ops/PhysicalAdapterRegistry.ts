import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../logger.js';
import type { UniversalMailboxAdapter } from './UniversalMailboxContract.js';
import type { UniversalCalendarAdapter } from './UniversalCalendarContract.js';
import type { GatewayChannelAdapter } from '../../gateways/GatewayChannelAdapter.js';

export interface AdapterEntry {
  id: string;
  type: 'email' | 'calendar' | 'whatsapp';
  config: Record<string, unknown>;
  status: 'configured' | 'running' | 'stopped' | 'error';
}

export class PhysicalAdapterRegistry {
  private static instance: PhysicalAdapterRegistry;
  private readonly storePath: string;
  private entries: Map<string, AdapterEntry> = new Map();

  private constructor(projectRoot: string) {
    this.storePath = path.join(projectRoot, 'data', 'credentials', 'physical-adapters.json');
    this.load();
  }

  public static getInstance(projectRoot?: string): PhysicalAdapterRegistry {
    if (!PhysicalAdapterRegistry.instance) {
      if (!projectRoot) throw new Error('projectRoot required for first init');
      PhysicalAdapterRegistry.instance = new PhysicalAdapterRegistry(projectRoot);
    }
    return PhysicalAdapterRegistry.instance;
  }

  private load(): void {
    try {
      if (fs.existsSync(this.storePath)) {
        const data = JSON.parse(fs.readFileSync(this.storePath, 'utf-8'));
        for (const e of data) this.entries.set(e.id, e);
      }
    } catch {
      this.entries = new Map();
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
    fs.writeFileSync(this.storePath, JSON.stringify([...this.entries.values()], null, 2));
  }

  public register(id: string, type: AdapterEntry['type'], config: Record<string, unknown>): void {
    this.entries.set(id, { id, type, config, status: 'configured' });
    this.save();
    logger.info(`[PhysicalAdapterRegistry] Registered ${type}:${id}`);
  }

  public get(id: string): AdapterEntry | undefined {
    return this.entries.get(id);
  }

  public list(): AdapterEntry[] {
    return [...this.entries.values()];
  }

  public updateStatus(id: string, status: AdapterEntry['status']): void {
    const e = this.entries.get(id);
    if (e) {
      e.status = status;
      this.save();
    }
  }
}
