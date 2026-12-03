/**
 * Interactive Setup Service
 *
 * Domain application service orchestrating provider discovery, configuration planning,
 * environment templating, and credential onboarding without vendor lock-in.
 */

import type { IEnvironmentStorePort } from '../../domain/ports/IEnvironmentStorePort.js';
import { FileEnvironmentStoreAdapter } from '../../infrastructure/adapters/FileEnvironmentStoreAdapter.js';
import { UNIVERSAL_PROVIDER_CATALOG } from '../../catalog/UniversalProviderCatalog.js';
import type {
  SetupPlan,
  SetupOptionItem,
  SetupApplyResult,
  SetupTokenStatus,
} from '../../domain/models/SetupModels.js';

export interface InteractiveSetupServiceOptions {
  readonly store?: IEnvironmentStorePort;
  readonly env?: NodeJS.ProcessEnv;
}

export class InteractiveSetupService {
  private readonly store: IEnvironmentStorePort;
  private readonly env: NodeJS.ProcessEnv;

  public constructor(options: InteractiveSetupServiceOptions = {}) {
    this.env = options.env || process.env;
    this.store = options.store || new FileEnvironmentStoreAdapter({ env: this.env });
  }

  public createSetupPlan(): SetupPlan {
    const unconfigured: SetupOptionItem[] = [];
    const recommended: SetupOptionItem[] = [];

    const priorityIds = new Set(['gemini', 'openai', 'anthropic', 'openrouter', 'groq', 'deepseek']);

    for (const entry of UNIVERSAL_PROVIDER_CATALOG) {
      const isConfigured = Boolean(this.env[entry.envKey]) ||
        Boolean(entry.envKeys && entry.envKeys.some((k) => Boolean(this.env[k])));

      if (!isConfigured) {
        const item: SetupOptionItem = {
          providerId: entry.id,
          label: entry.name,
          category: entry.category,
          envKey: entry.envKey,
          recommendedModel: entry.defaultModel || 'auto',
          description: `${entry.name} (${entry.category}) using ${entry.protocol}`,
        };

        unconfigured.push(item);
        if (priorityIds.has(entry.id)) {
          recommended.push(item);
        }
      }
    }

    const stateDir = this.store.resolveStateDir();
    const targetEnvPath = this.store.resolveSetupLocalEnvPath();

    return {
      unconfiguredProviders: unconfigured,
      recommendedProviders: recommended,
      targetEnvPath,
      stateDir,
      templateGenerated: false,
    };
  }

  public generateTemplateFile(): { templatePath: string; keyCount: number } {
    const plan = this.createSetupPlan();
    const keys = plan.recommendedProviders.map((p) => p.envKey);
    const templatePath = this.store.generateEnvTemplate(plan.targetEnvPath, keys);

    return {
      templatePath,
      keyCount: keys.length,
    };
  }

  /**
   * Describe the user-local env without ever exposing values.
   * The CLI uses this to show which keys `setup apply` can load.
   */
  public describeLocalEnv(): { path: string; exists: boolean; keyNames: readonly string[] } {
    const filePath = this.store.resolveSetupLocalEnvPath();
    const snapshot = this.store.readEnvFile(filePath);
    return {
      path: filePath,
      exists: snapshot.exists,
      keyNames: snapshot.keys,
    };
  }

  public applyConfiguration(entries: Record<string, string>): SetupApplyResult {
    const targetPath = this.store.resolveSetupLocalEnvPath();
    const keysToWrite = Object.keys(entries).filter((k) => entries[k] && entries[k].trim().length > 0);

    if (keysToWrite.length === 0) {
      return {
        success: false,
        writtenKeys: [],
        envPath: targetPath,
        message: 'No valid non-empty configuration entries provided.',
      };
    }

    try {
      this.store.writeEnvFile(targetPath, entries);
      return {
        success: true,
        writtenKeys: keysToWrite,
        envPath: targetPath,
        message: `Successfully configured ${keysToWrite.length} key(s) in ${targetPath}`,
      };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        writtenKeys: [],
        envPath: targetPath,
        message: `Failed to write setup environment: ${msg}`,
      };
    }
  }

  public checkTokenStatus(): SetupTokenStatus {
    const token = this.env.ZAVORTH_MANAGEMENT_TOKEN || this.env.ZAVORTH_API_TOKEN;
    const localPath = this.store.resolveSetupLocalEnvPath();
    const localSnapshot = this.store.readEnvFile(localPath);
    const hasLocalToken = localSnapshot.keys.includes('ZAVORTH_MANAGEMENT_TOKEN') ||
      localSnapshot.keys.includes('ZAVORTH_API_TOKEN');

    return {
      configured: Boolean(token && token.trim().length > 0),
      localPath,
      hasLocalToken,
      tokenPrefix: token ? `${token.slice(0, 4)}...` : undefined,
    };
  }
}
