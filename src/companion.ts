import os from 'os';
import process from 'process';
import path from 'path';
import { CompanionBootstrapper } from './domain/nodes/companion/CompanionBootstrapper.js';
import { NodePairingManager } from './domain/nodes/pairing/NodePairingManager.js';
import { errorMessage } from './utils/errorLike.js';
import { loadCompanionYaml } from './shared/config/companionGate.js';
import { yamlFirst } from './shared/config/yamlPrecedence.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';
import { logger } from './logger.js';
export type CompanionCliOptions = {

  passcode: string | null;

  once: boolean;
  baseUrl: string;
  token: string | null;
  nodeId: string | null;
  label: string | null;
  workspace: string;
  stateFile: string | null;
  surface: string;
  deviceModel: string | null;
  appVersion: string | null;
  networkType: string | null;
  locationLabel: string | null;
  intervalMs: number;
  capabilities: string[];
};

function getOptionValue(argv: string[], name: string): string | null {
  const prefix = `${name}=`;
  const direct = argv.find((entry) => entry.startsWith(prefix));
  if (direct) {
    return direct.slice(prefix.length);
  }
  const index = argv.findIndex((entry) => entry === name);
  if (index >= 0) {
    return argv[index + 1] || null;
  }
  return null;
}

function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(name);
}

function normalizeBaseUrl(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  if (!raw) {
    return 'http://127.0.0.1:33333';
  }
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

function normalizeNodeId(input: string | null | undefined): string | null {
  const normalized = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || null;
}

export function parseCompanionArgs(argv: string[]): CompanionCliOptions {
  const positional = argv.filter((entry) => !entry.startsWith('--'));
  const passcode = String(getOptionValue(argv, '--passcode') || positional[0] || '').trim() || null;
  const workspace = path.resolve(String(getOptionValue(argv, '--workspace') || process.cwd()).trim() || process.cwd());
  const companionYaml = loadCompanionYaml();
  const yamlString = (value: string | undefined): string | null =>
    typeof value === 'string' && value.trim() !== '' ? value : null;
  return {
    passcode,
    once: hasFlag(argv, '--once'),
    baseUrl: normalizeBaseUrl(getOptionValue(argv, '--base-url') || yamlString(companionYaml.meshBaseUrl) || yamlFirst(null, envString('ZAVORTH_NODE_MESH_BASE_URL'), 'ZAVORTH_NODE_MESH_BASE_URL', 'companion.meshBaseUrl', (raw) => raw, '') || ''),
    token: String(getOptionValue(argv, '--token') || secrets.get('ZAVORTH_NODE_MESH_TOKEN') || '').trim() || null,
    nodeId: normalizeNodeId(getOptionValue(argv, '--node-id') || yamlString(companionYaml.nodeId) || yamlFirst(null, envString('ZAVORTH_NODE_ID'), 'ZAVORTH_NODE_ID', 'companion.nodeId', (raw) => raw, '') || `desktop-${os.hostname()}`),
    label: String(getOptionValue(argv, '--label') || yamlString(companionYaml.label) || yamlFirst(null, envString('ZAVORTH_NODE_LABEL'), 'ZAVORTH_NODE_LABEL', 'companion.label', (raw) => raw, '') || '').trim() || null,
    workspace,
    stateFile: String(getOptionValue(argv, '--state-file') || '').trim() || null,
    surface: String(getOptionValue(argv, '--surface') || yamlString(companionYaml.surface) || yamlFirst(null, envString('ZAVORTH_NODE_SURFACE'), 'ZAVORTH_NODE_SURFACE', 'companion.surface', (raw) => raw, '') || 'desktop-companion').trim() || 'desktop-companion',
    deviceModel: String(getOptionValue(argv, '--device-model') || yamlString(companionYaml.deviceModel) || yamlFirst(null, envString('ZAVORTH_NODE_HOST_DEVICE_MODEL'), 'ZAVORTH_NODE_HOST_DEVICE_MODEL', 'companion.deviceModel', (raw) => raw, '') || '').trim() || null,
    appVersion: String(getOptionValue(argv, '--app-version') || yamlString(companionYaml.appVersion) || yamlFirst(null, envString('ZAVORTH_NODE_HOST_APP_VERSION'), 'ZAVORTH_NODE_HOST_APP_VERSION', 'companion.appVersion', (raw) => raw, '') || '').trim() || null,
    networkType: String(getOptionValue(argv, '--network-type') || yamlString(companionYaml.networkType) || yamlFirst(null, envString('ZAVORTH_NODE_HOST_NETWORK_TYPE'), 'ZAVORTH_NODE_HOST_NETWORK_TYPE', 'companion.networkType', (raw) => raw, '') || '').trim() || null,
    locationLabel: String(getOptionValue(argv, '--location-label') || yamlString(companionYaml.locationLabel) || yamlFirst(null, envString('ZAVORTH_NODE_HOST_LOCATION_LABEL'), 'ZAVORTH_NODE_HOST_LOCATION_LABEL', 'companion.locationLabel', (raw) => raw, '') || '').trim() || null,
    intervalMs: Math.max(3000, Number(getOptionValue(argv, '--interval-ms') || (companionYaml.heartbeatIntervalMs ?? yamlFirst(null, envString('ZAVORTH_NODE_HEARTBEAT_INTERVAL_MS'), 'ZAVORTH_NODE_HEARTBEAT_INTERVAL_MS', 'companion.heartbeatIntervalMs', (raw) => raw, '')) || '15000') || 15000),
    capabilities: String(getOptionValue(argv, '--capabilities') || yamlString(companionYaml.capabilities) || yamlFirst(null, envString('ZAVORTH_NODE_CAPABILITIES'), 'ZAVORTH_NODE_CAPABILITIES', 'companion.capabilities', (raw) => raw, '') || 'device.info,system.run,files.read,files.write,files.watch,browser.proxy,clipboard.read,clipboard.write,notifications.send,screen.capture')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  };
}

export async function runCompanionCli(argv: string[] = process.argv.slice(2)): Promise<number> {
  const options = parseCompanionArgs(argv);
  const pairingManager = new NodePairingManager({
    baseUrl: options.baseUrl,
    token: options.token,
    nodeId: options.nodeId,
    label: options.label,
    capabilityIds: options.capabilities,
    workspace: options.workspace,
    surface: options.surface,
    stateFile: options.stateFile || undefined,
  });
  const bootstrapper = new CompanionBootstrapper({
    pairingManager,
    once: options.once,
    workspaceRoot: options.workspace,
    stateFile: options.stateFile || undefined,
    capabilities: options.capabilities,
    intervalMs: options.intervalMs,
    token: options.token,
    surface: options.surface,
    hostname: os.hostname(),
    deviceModel: options.deviceModel || options.label,
    appVersion: options.appVersion,
    networkType: options.networkType,
    locationLabel: options.locationLabel,
  });

  const stop = async () => {
    await bootstrapper.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => {
    void stop();
  });
  process.on('SIGTERM', () => {
    void stop();
  });

  try {
    await bootstrapper.startCompanion(options.passcode || undefined);
    if (options.once) {
      return 0;
    }
    return await new Promise<number>((resolve, reject) => {
      process.once('SIGINT', () => resolve(0));
      process.once('SIGTERM', () => resolve(0));
      process.once('uncaughtException', (error) => reject(error));
    });
  } catch (error: unknown) {logger.error('[Companion] Failed to start Zavorth Desktop Companion:', errorMessage(error));
    return 1;
  }
}

const invokedAsCompanionScript = (() => {
  const entry = path.resolve(process.argv[1] || '');
  return entry.endsWith(`${path.sep}companion.js`) || entry.endsWith(`${path.sep}companion.ts`);
})();

if (invokedAsCompanionScript) {
  runCompanionCli().then((code) => {
    process.exitCode = code;
  });
}
