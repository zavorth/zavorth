import dotenv from 'dotenv';
import path from 'path';
import { buildChannelConfig, buildDiscordBridgeConfig } from './channelConfig';

import {
  findProjectRoot,
  readZavorthEnv,
  resolveDefaultZavorthProductMode,
  resolveDefaultZavorthProfile,
} from '../configHelpers';

import { buildExecutionHostConfig } from './executionHostConfig';
import { buildProviderConfig } from './providerConfig';
import { buildRuntimePathConfig } from './runtimePathConfig';
import { buildSurfaceConfig } from './surfaceConfig';
import { buildWebRuntimeConfig } from './webRuntimeConfig';
import { buildLocaleConfig } from './localeConfig';
import { buildInstanceConfig } from './instanceConfig';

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

  return {
    projectRoot,
    ...buildSurfaceConfig(projectRoot, publicTunnelStateFileFallback),
    ...buildChannelConfig(projectRoot),
    ...buildWebRuntimeConfig(projectRoot),
    ...buildDiscordBridgeConfig(projectRoot),
    ...buildProviderConfig(projectRoot),
    ...buildExecutionHostConfig(projectRoot, defaultProfile, defaultProductMode),
    ...buildRuntimePathConfig(projectRoot, publicTunnelStateFileFallback),
    ...buildLocaleConfig(),
    ...buildInstanceConfig(),
  };
}

export type ZavorthConfig = ReturnType<typeof buildZavorthConfig>;
