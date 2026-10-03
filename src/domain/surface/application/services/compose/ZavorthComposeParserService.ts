/**
 * Zavorth Compose Parser Service.
 * Parses, validates, and resolves declarative multi-agent stack configurations
 * defined in `zavorth.compose.yml` or JSON equivalents.
 * Strictly typed (Zero any) and EN-First.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import yaml from 'js-yaml';

export interface AgentRuntimeComposeService {
  model: string;
  provider: string;
  fallback?: Array<{ provider: string; model: string }>;
  temperature?: number;
  maxTokens?: number;
}

export interface MemoryComposeService {
  provider: string;
  consolidation?: {
    autoOnSessionClose?: boolean;
    intervalSessions?: number;
    minConfidence?: number;
  };
  storage?: {
    path?: string;
  };
}

export interface SwarmComposeService {
  isolation: 'worktree' | 'none';
  maxConcurrency?: number;
  worktreeRoot?: string;
  autoCleanup?: boolean;
}

export interface PluginsComposeService {
  autoload?: boolean;
  directory?: string;
  governance?: {
    requireConfirmationOnMutation?: boolean;
  };
}

export interface ToolsComposeService {
  builtin?: string[];
  disabled?: string[];
}

export interface ZavorthComposeConfig {
  version: string;
  name: string;
  services: {
    agentRuntime?: AgentRuntimeComposeService;
    memory?: MemoryComposeService;
    swarm?: SwarmComposeService;
    plugins?: PluginsComposeService;
    tools?: ToolsComposeService;
  };
}

export interface ComposeValidationResult {
  valid: boolean;
  config?: ZavorthComposeConfig;
  errors: string[];
}

export class ZavorthComposeParserService {
  public static parse(content: string): ComposeValidationResult {
    const errors: string[] = [];
    let raw: unknown;

    try {
      raw = yaml.load(content);
    } catch (err: unknown) {
      return {
        valid: false,
        errors: [`Invalid YAML syntax: ${err instanceof Error ? err.message : String(err)}`],
      };
    }

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {
        valid: false,
        errors: ['Compose configuration root must be a YAML object.'],
      };
    }

    const dict = raw as Record<string, unknown>;
    const version = typeof dict.version === 'string' ? dict.version.trim() : '';
    const name = typeof dict.name === 'string' ? dict.name.trim() : '';

    if (!version) {
      errors.push('Missing required root property "version".');
    }
    if (!name) {
      errors.push('Missing required root property "name".');
    }

    if (!dict.services || typeof dict.services !== 'object' || Array.isArray(dict.services)) {
      errors.push('Missing required root object "services".');
    }

    if (errors.length > 0) {
      return { valid: false, errors };
    }

    const rawServices = dict.services as Record<string, unknown>;

    const config: ZavorthComposeConfig = {
      version,
      name,
      services: {
        agentRuntime: rawServices.agentRuntime ? (rawServices.agentRuntime as AgentRuntimeComposeService) : undefined,
        memory: rawServices.memory ? (rawServices.memory as MemoryComposeService) : undefined,
        swarm: rawServices.swarm ? (rawServices.swarm as SwarmComposeService) : undefined,
        plugins: rawServices.plugins ? (rawServices.plugins as PluginsComposeService) : undefined,
        tools: rawServices.tools ? (rawServices.tools as ToolsComposeService) : undefined,
      },
    };

    return {
      valid: true,
      config,
      errors: [],
    };
  }

  private static activeConfig: ZavorthComposeConfig | null = null;

  public static getActiveConfig(): ZavorthComposeConfig | null {
    return this.activeConfig;
  }

  public static setActiveConfig(config: ZavorthComposeConfig | null): void {
    this.activeConfig = config;
  }

  public static initializeFromProjectRoot(projectRoot: string): ZavorthComposeConfig | null {
    const defaultComposePath = path.join(path.resolve(projectRoot), 'zavorth.compose.yml');
    if (!fs.existsSync(defaultComposePath)) {
      return null;
    }

    const result = this.loadFromFile(defaultComposePath);
    if (result.valid && result.config) {
      this.activeConfig = result.config;
      return result.config;
    }
    return null;
  }

  public static loadFromFile(filePath: string): ComposeValidationResult {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      return {
        valid: false,
        errors: [`File not found at path "${resolved}".`],
      };
    }

    try {
      const content = fs.readFileSync(resolved, 'utf-8');
      return this.parse(content);
    } catch (err: unknown) {
      return {
        valid: false,
        errors: [`Failed to read file: ${err instanceof Error ? err.message : String(err)}`],
      };
    }
  }
}
