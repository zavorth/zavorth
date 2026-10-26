import fs from 'node:fs';
import path from 'node:path';
import {
  BankIntegrationManifestSchema,
  type BankIntegrationManifest,
} from './BankIntegrationManifestSchema.js';
import { DynamicBankRailEnvelope } from './DynamicBankRailEnvelope.js';
import type { UserCredentialVaultService } from '../../../../domain/security/vault/UserCredentialVaultService.js';
import type { AgentContextTaintTracker } from '../../../../domain/security/sentinel/AgentContextTaintTracker.js';

export interface RegisterDynamicRailResult {
  readonly success: boolean;
  readonly railId?: string;
  readonly adapter?: DynamicBankRailEnvelope;
  readonly error?: string;
}

export interface DynamicBankCatalogRegistryOptions {
  readonly vaultService?: UserCredentialVaultService;
  readonly taintTracker?: AgentContextTaintTracker;
}

export class DynamicBankCatalogRegistry {
  private readonly adaptersById = new Map<string, DynamicBankRailEnvelope>();
  private readonly vaultService?: UserCredentialVaultService;
  private readonly taintTracker?: AgentContextTaintTracker;

  public constructor(options: DynamicBankCatalogRegistryOptions = {}) {
    this.vaultService = options.vaultService;
    this.taintTracker = options.taintTracker;
  }

  /**
   * Validates a raw manifest against the strict Zod schema and mounts
   * the dynamic rail adapter in memory.
   */
  public registerDynamicRail(manifestRaw: unknown): RegisterDynamicRailResult {
    const parseResult = BankIntegrationManifestSchema.safeParse(manifestRaw);
    if (!parseResult.success) {
      const issueSummary = parseResult.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');
      return {
        success: false,
        error: `Invalid bank manifest schema: ${issueSummary}`,
      };
    }

    const manifest: BankIntegrationManifest = parseResult.data;
    const adapter = new DynamicBankRailEnvelope({
      manifest,
      vaultService: this.vaultService,
      taintTracker: this.taintTracker,
    });

    this.adaptersById.set(adapter.id, adapter);

    return {
      success: true,
      railId: adapter.id,
      adapter,
    };
  }

  public unregisterDynamicRail(id: string): boolean {
    return this.adaptersById.delete(id);
  }

  public getRail(id: string): DynamicBankRailEnvelope | undefined {
    return this.adaptersById.get(id);
  }

  public listRails(): readonly DynamicBankRailEnvelope[] {
    return Array.from(this.adaptersById.values());
  }

  /**
   * Loads and registers all *.bank.json files from a given directory.
   */
  public loadFromDirectory(dirPath: string): { registered: number; errors: readonly string[] } {
    if (!fs.existsSync(dirPath)) {
      return { registered: 0, errors: [`Directory does not exist: ${dirPath}`] };
    }

    const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.bank.json'));
    let registeredCount = 0;
    const errors: string[] = [];

    for (const file of files) {
      try {
        const fullPath = path.join(dirPath, file);
        const content = fs.readFileSync(fullPath, 'utf8');
        const rawJson = JSON.parse(content);
        const result = this.registerDynamicRail(rawJson);
        if (result.success) {
          registeredCount++;
        } else {
          errors.push(`${file}: ${result.error}`);
        }
      } catch (err: unknown) {
        errors.push(`${file}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return { registered: registeredCount, errors };
  }
}

let globalDynamicBankCatalogRegistry: DynamicBankCatalogRegistry | undefined;

export function getGlobalDynamicBankCatalogRegistry(): DynamicBankCatalogRegistry {
  if (!globalDynamicBankCatalogRegistry) {
    globalDynamicBankCatalogRegistry = new DynamicBankCatalogRegistry();
  }
  return globalDynamicBankCatalogRegistry;
}
