import dotenv from 'dotenv';
import path from 'path';
import { buildChannelConfig, buildDiscordBridgeConfig } from './channelConfig.js';

import {
  findProjectRoot,
  readZavorthEnv,
  resolveDefaultZavorthProductMode,
  resolveDefaultZavorthProfile,
} from '../configHelpers.js';

import { buildExecutionHostConfig } from './executionHostConfig.js';
import { buildProviderConfig } from './providerConfig.js';
import { buildRuntimePathConfig } from './runtimePathConfig.js';
import { buildSentinelConfig } from './sentinelConfig.js';
import { buildSurfaceConfig } from './surfaceConfig.js';
import { buildWebRuntimeConfig } from './webRuntimeConfig.js';
import { buildLocaleConfig } from './localeConfig.js';
import { buildInstanceConfig } from './instanceConfig.js';

// Singleton config instance
let _config: ReturnType<typeof buildZavorthConfig> | null = null;

export function getZavorthConfig() {
  if (!_config) {
    _config = buildZavorthConfig();
  }
  return _config;
}

export const config = new Proxy({} as ReturnType<typeof buildZavorthConfig>, {
  get(_target, prop) {
    return (getZavorthConfig() as Record<string | symbol, unknown>)[prop];
  },
  set(_target, prop, value) {
    (getZavorthConfig() as Record<string | symbol, unknown>)[prop] = value;
    return true;
  },
  has(_target, prop) {
    return prop in getZavorthConfig();
  },
});

export function buildZavorthConfig() {
  const projectRoot = findProjectRoot();
  const publicTunnelStateFileFallback = path.resolve(
    projectRoot,
    'data',
    'runtime',
    'zavorth-public-tunnel.json',
  );

  // Keep dotenv loading centralized so src/config/index.ts stays a thin aggregator.
  if (process.env.NODE_ENV !== 'test') {
    dotenv.config({ path: path.join(projectRoot, '.env') });
  }

  const defaultProfile = resolveDefaultZavorthProfile(
    readZavorthEnv('ZAVORTH_PROFILE', 'core'),
  );
  const defaultProductMode = resolveDefaultZavorthProductMode(
    process.env.ZAVORTH_PRODUCT_MODE || '',
    defaultProfile,
  );

  const providerConfig = buildProviderConfig(projectRoot);
  const built = {
    projectRoot,
    ...buildSurfaceConfig(projectRoot, publicTunnelStateFileFallback),
    ...buildChannelConfig(projectRoot),
    ...buildWebRuntimeConfig(projectRoot),
    ...buildDiscordBridgeConfig(projectRoot),
    ...buildSentinelConfig(),
    ...providerConfig,
    ...buildExecutionHostConfig(projectRoot, defaultProfile, defaultProductMode),
    ...buildRuntimePathConfig(projectRoot, publicTunnelStateFileFallback),
    ...buildLocaleConfig(),
    ...buildInstanceConfig(),
  };

  // Provider selection is late-bound: the spread above freezes the provider
  // properties into plain values, so the two selection accessors are restored
  // as live descriptors — an operator switch is observed without a restart.
  const liveSelectionDescriptors: PropertyDescriptorMap = {};
  for (const key of ['llmProvider', 'providerConfigured'] as const) {
    const descriptor = Object.getOwnPropertyDescriptor(providerConfig, key);
    if (descriptor) {
      liveSelectionDescriptors[key] = descriptor;
    }
  }
  Object.defineProperties(built, liveSelectionDescriptors);

  return built;
}

export type ZavorthConfig = ReturnType<typeof buildZavorthConfig>;
