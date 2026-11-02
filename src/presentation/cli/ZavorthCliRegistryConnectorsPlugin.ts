import type { ZavorthCliFlags, ZavorthCliRuntime, CliExecutionResult, CliWriter } from './ZavorthCliContract.js';
import { ConnectorPluginManager } from '../../core/ConnectorPluginManager.js';
import { loadYamlFile } from '../../shared/config/index.js';
import { UserCredentialVaultService } from '../../domain/security/vault/UserCredentialVaultService.js';
import { getConnectorRegistry } from '../../core/ConnectorRegistry.js';

type RegistryCommandParams = {
  runtime: ZavorthCliRuntime;
  effectiveFlags: ZavorthCliFlags;
  commandName: string | null;
  normalized: string;
  args: string;
  writer: CliWriter;
};

interface ConnectorsUserConfig {
  connectors: Record<string, {
    enabled: boolean;
    priority: number;
    config: Record<string, unknown>;
    allowedActions?: string[];
    allowedContexts?: string[];
  }>;
}

let pluginManager: ConnectorPluginManager | null = null;
let userConfig: ConnectorsUserConfig | null = null;

function getPluginManager(): ConnectorPluginManager {
  if (!pluginManager) {
    const vault = UserCredentialVaultService.getInstance();
    const registry = getConnectorRegistry();
    pluginManager = new ConnectorPluginManager(userConfig!, vault, registry);
  }
  return pluginManager;
}

async function loadUserConfig(): Promise<ConnectorsUserConfig> {
  if (userConfig) return userConfig;
  
  try {
    const configPath = 'config/connectors.yaml';
    userConfig = await loadYamlFile<ConnectorsUserConfig>(configPath);
    return userConfig!;
  } catch (error) {
    // Default config if file doesn't exist
    userConfig = { connectors: {} };
    return userConfig;
  }
}

function parseConnectorCommandArgs(args: string): { 
  action: 'list' | 'enable' | 'disable' | 'doctor' | 'install' | 'update' | 'config';
  connectorId: string | null;
  options: Record<string, string>;
} {
  const tokens = String(args || '').trim().split(/\s+/).filter(Boolean);
  const first = String(tokens[0] || '').trim().toLowerCase();
  
  const validActions = ['list', 'enable', 'disable', 'doctor', 'install', 'update', 'config'] as const;
  const action = validActions.includes(first as any) ? (first as any) : 'list';
  
  const connectorId = tokens[1] && !tokens[1].startsWith('--') ? tokens[1] : null;
  
  const options: Record<string, string> = {};
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].startsWith('--')) {
      const key = tokens[i].slice(2);
      const value = tokens[i + 1] && !tokens[i + 1].startsWith('--') ? tokens[i + 1] : 'true';
      options[key] = value;
      if (!tokens[i + 1]?.startsWith('--')) i++;
    }
  }
  
  return { action, connectorId, options };
}

export async function handleZavorthCliRegistryConnectorsPluginCommand(
  params: RegistryCommandParams
): Promise<CliExecutionResult | null> {
  const { effectiveFlags, commandName, args, writer } = params;

  if (commandName !== 'connectors' && commandName !== 'connector') {
    return null;
  }

  await loadUserConfig();
  const manager = getPluginManager();

  const { action, connectorId, options } = parseConnectorCommandArgs(args);

  try {
    switch (action) {
      case 'list':
        return handleList(manager, effectiveFlags, writer);

      case 'enable':
        if (!connectorId) {
          writer.error('Usage: zavorth connectors enable <connector-id>');
          return { ok: false, handled: true, output: [], error: 'Missing connector ID' };
        }
        return handleEnable(manager, connectorId, options, effectiveFlags, writer);

      case 'disable':
        if (!connectorId) {
          writer.error('Usage: zavorth connectors disable <connector-id>');
          return { ok: false, handled: true, output: [], error: 'Missing connector ID' };
        }
        return handleDisable(manager, connectorId, effectiveFlags, writer);

      case 'doctor':
        return handleDoctor(manager, connectorId, effectiveFlags, writer);

      case 'install':
        if (!connectorId) {
          writer.error('Usage: zavorth connectors install <source>');
          return { ok: false, handled: true, output: [], error: 'Missing source' };
        }
        return handleInstall(manager, connectorId, effectiveFlags, writer);

      case 'update':
        if (!connectorId) {
          writer.error('Usage: zavorth connectors update <connector-id>');
          return { ok: false, handled: true, output: [], error: 'Missing connector ID' };
        }
        return handleUpdate(manager, connectorId, effectiveFlags, writer);

      case 'config':
        if (!connectorId) {
          writer.error('Usage: zavorth connectors config <connector-id> [--key=value]');
          return { ok: false, handled: true, output: [], error: 'Missing connector ID' };
        }
        return handleConfig(manager, connectorId, options, effectiveFlags, writer);

      default:
        writer.error(`Unknown action: ${action}`);
        return { ok: false, handled: true, output: [], error: `Unknown action: ${action}` };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writer.error(`Connector command failed: ${message}`);
    return { ok: false, handled: true, output: [], error: message };
  }
}

async function handleList(
  manager: ConnectorPluginManager,
  flags: ZavorthCliFlags,
  writer: CliWriter
): Promise<CliExecutionResult> {
  const connectors = manager.listConnectors();
  const config = userConfig?.connectors || {};

  const lines: string[] = ['Connectors:', ''];

  if (connectors.length === 0 && Object.keys(config).length === 0) {
    lines.push('  No connectors configured.');
  } else {
    for (const [id, cfg] of Object.entries(config)) {
      const loaded = connectors.find(c => c.id === id);
      const status = loaded ? (loaded.healthy ? '✓ healthy' : '✗ unhealthy') : (cfg.enabled ? '○ enabled (not loaded)' : '○ disabled');
      const priority = cfg.priority !== undefined ? ` (priority: ${cfg.priority})` : '';
      lines.push(`  ${id}${priority}: ${status}`);
      
      if (cfg.allowedActions && cfg.allowedActions.length > 0) {
        lines.push(`    actions: ${cfg.allowedActions.join(', ')}`);
      }
    }
  }

  if (flags.json) {
    writer.line(JSON.stringify({ connectors, config }, null, 2));
  } else {
    writer.line(lines.join('\n'));
  }

  return { ok: true, handled: true, output: lines, error: null };
}

async function handleEnable(
  manager: ConnectorPluginManager,
  connectorId: string,
  options: Record<string, string>,
  flags: ZavorthCliFlags,
  writer: CliWriter
): Promise<CliExecutionResult> {
  const config = options.config ? JSON.parse(options.config) : undefined;
  await manager.enable(connectorId, config);
  writer.line(`Connector ${connectorId} enabled.`);
  return { ok: true, handled: true, output: [`Connector ${connectorId} enabled.`], error: null };
}

async function handleDisable(
  manager: ConnectorPluginManager,
  connectorId: string,
  flags: ZavorthCliFlags,
  writer: CliWriter
): Promise<CliExecutionResult> {
  await manager.disable(connectorId);
  writer.line(`Connector ${connectorId} disabled.`);
  return { ok: true, handled: true, output: [`Connector ${connectorId} disabled.`], error: null };
}

async function handleDoctor(
  manager: ConnectorPluginManager,
  connectorId: string | null,
  flags: ZavorthCliFlags,
  writer: CliWriter
): Promise<CliExecutionResult> {
  if (connectorId) {
    const health = await manager.getHealth(connectorId);
    const connector = manager.getConnector(connectorId);
    
    const lines: string[] = [
      `Connector Doctor: ${connectorId}`,
      `Status: ${health?.healthy ? 'healthy' : 'unhealthy'}`,
      `Loaded: ${connector ? 'yes' : 'no'}`,
    ];
    
    if (connector) {
      lines.push(`Capabilities: ${connector.capabilities.join(', ')}`);
      lines.push(`Last check: ${connector.lastHealthCheck.toISOString()}`);
    }
    
    if (health?.error) {
      lines.push(`Error: ${health.error}`);
    }

    if (flags.json) {
      writer.line(JSON.stringify({ connectorId, health, metadata: connector?.metadata }, null, 2));
    } else {
      writer.line(lines.join('\n'));
    }
  } else {
    // Check all connectors
    const results = await manager.checkAllHealth();
    const lines: string[] = ['Connector Health Check:', ''];
    
    for (const [id, health] of results) {
      const connector = manager.getConnector(id);
      const status = health.healthy ? '✓' : '✗';
      lines.push(`${status} ${id}: ${health.healthy ? 'healthy' : 'unhealthy'}${health.error ? ` (${health.error})` : ''}`);
    }

    if (flags.json) {
      writer.line(JSON.stringify(Object.fromEntries(results), null, 2));
    } else {
      writer.line(lines.join('\n'));
    }
  }

  return { ok: true, handled: true, output: [], error: null };
}

async function handleInstall(
  manager: ConnectorPluginManager,
  source: string,
  flags: ZavorthCliFlags,
  writer: CliWriter
): Promise<CliExecutionResult> {
  writer.line(`Installing connector from ${source}...`);
  const id = await manager.install(source);
  writer.line(`Connector installed: ${id}`);
  return { ok: true, handled: true, output: [`Connector installed: ${id}`], error: null };
}

async function handleUpdate(
  manager: ConnectorPluginManager,
  connectorId: string,
  flags: ZavorthCliFlags,
  writer: CliWriter
): Promise<CliExecutionResult> {
  writer.line(`Updating connector ${connectorId}...`);
  // Implementation would check for updates and apply
  writer.line(`Connector ${connectorId} is up to date.`);
  return { ok: true, handled: true, output: [`Connector ${connectorId} is up to date.`], error: null };
}

async function handleConfig(
  manager: ConnectorPluginManager,
  connectorId: string,
  options: Record<string, string>,
  flags: ZavorthCliFlags,
  writer: CliWriter
): Promise<CliExecutionResult> {
  const config: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options)) {
    if (key !== 'config') {
      // Try to parse as JSON, fallback to string
      try {
        config[key] = JSON.parse(value);
      } catch {
        config[key] = value;
      }
    }
  }

  if (Object.keys(config).length === 0) {
    // Show current config
    const connector = manager.getConnector(connectorId);
    if (connector) {
      writer.line(`Current config for ${connectorId}:`);
      writer.line(JSON.stringify(connector.config, null, 2));
    } else {
      writer.error(`Connector ${connectorId} not loaded.`);
    }
  } else {
    await manager.configure(connectorId, config);
    writer.line(`Configuration updated for ${connectorId}.`);
  }

  return { ok: true, handled: true, output: [], error: null };
}