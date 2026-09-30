/**
 * Built-in provider plugin declaration: catalog metadata (name, aliases,
 * auth, env vars, default model) plus the factory that instantiates the
 * provider client. Disk and seam plugins are described separately.
 */

import type { ILlmProvider } from '../ILlmProvider.js';
import type { ProviderFactoryRuntimeTarget } from '../ProviderFactory.js';

export interface ProviderPluginDeclaration {
  name: string;
  aliases?: string[];
  description?: string;
  envVars?: string[];
  baseUrl?: string;
  authType?: 'api_key' | 'oauth' | 'aws_credentials' | 'none';
  defaultModel?: string;
}

export type ProviderPluginFactory = (target: ProviderFactoryRuntimeTarget) => ILlmProvider;

export interface ProviderPlugin {
  manifest: ProviderPluginDeclaration;
  create: ProviderPluginFactory;
}
