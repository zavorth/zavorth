import type { ILlmProvider } from '../ILlmProvider.js';
import type { ProviderFactoryRuntimeTarget } from '../ProviderFactory.js';

export interface ProviderPluginManifest {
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
  manifest: ProviderPluginManifest;
  create: ProviderPluginFactory;
}

export interface ChannelPluginManifest {
  name: string;
  type: 'channel';
  id?: string;
  label?: string;
  description?: string;
  main?: string;
  maxMessageLength?: number;
  supportsMedia?: boolean;
  supportsInteractiveApprovals?: boolean;
  isPublicSurface?: boolean;
}

export interface ChannelPlugin {
  manifest: ChannelPluginManifest;
  descriptor: unknown;
  send?: (
    target: string,
    content: string | Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => Promise<unknown>;
}

