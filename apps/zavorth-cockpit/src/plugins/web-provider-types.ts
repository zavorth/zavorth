import type { TSchema } from "typebox";
import type { ZavorthConfig } from "../config/types.zavorth.js";
import type { RuntimeEnv } from "../runtime.js";
import type {
  RuntimeWebFetchMetadata,
  RuntimeWebSearchMetadata,
} from "../secrets/runtime-web-tools.types.js";
import type { WizardPrompter } from "../wizard/prompts.js";
import type { SecretInputMode } from "./provider-auth-types.js";

export type WebSearchProviderToolDefinition = {
  description: string;
  parameters: TSchema;
  execute: (
    args: Record<string, unknown>,
    context?: WebSearchProviderToolExecutionContext,
  ) => Promise<Record<string, unknown>>;
};

export type WebFetchProviderToolDefinition = {
  description: string;
  parameters: TSchema;
  execute: (
    args: Record<string, unknown>,
    context?: { signal?: AbortSignal },
  ) => Promise<Record<string, unknown>>;
};

type WebSearchProviderContext = {
  config?: ZavorthConfig;
  searchConfig?: Record<string, unknown>;
  runtimeMetadata?: RuntimeWebSearchMetadata;
  agentDir?: string;
};

export type WebSearchProviderToolExecutionContext = {
  signal?: AbortSignal;
  /** Synchronous caller fence; non-HTTP transports must invoke it before each side effect. */
  assertCurrent?: () => void;
  /** Host-selected model/profile; model-backed providers preserve matching provider selections. */
  modelSelection?: { provider: string; model: string; authProfileId?: string };
};

type WebFetchProviderContext = {
  config?: ZavorthConfig;
  fetchConfig?: Record<string, unknown>;
  runtimeMetadata?: RuntimeWebFetchMetadata;
};

export type WebSearchCredentialResolutionSource = "config" | "secretRef" | "env" | "missing";

export type WebSearchProviderSetupContext = {
  config: ZavorthConfig;
  runtime: RuntimeEnv;
  prompter: WizardPrompter;
  quickstartDefaults?: boolean;
  secretInputMode?: SecretInputMode;
};

export type WebFetchCredentialResolutionSource = "config" | "secretRef" | "env" | "missing";

type WebProviderPluginBase = {
  id: string;
  label: string;
  hint: string;
  requiresCredential?: boolean;
  credentialLabel?: string;
  envVars: string[];
  placeholder: string;
  signupUrl: string;
  docsUrl?: string;
  autoDetectOrder?: number;
  credentialPath: string;
  inactiveSecretPaths?: string[];
  getCredentialValue: (config?: Record<string, unknown>) => unknown;
  setCredentialValue: (configTarget: Record<string, unknown>, value: unknown) => void;
  getConfiguredCredentialValue?: (config?: ZavorthConfig) => unknown;
  setConfiguredCredentialValue?: (configTarget: ZavorthConfig, value: unknown) => void;
  getConfiguredCredentialFallback?: (config?: ZavorthConfig) =>
    | {
        path: string;
        value: unknown;
      }
    | undefined;
  applySelectionConfig?: (config: ZavorthConfig) => ZavorthConfig;
};

export type WebSearchProviderPlugin = WebProviderPluginBase & {
  /** Settings subtree relative to this plugin's config; null hides inline settings. Defaults to ["webSearch"]. */
  configPath?: readonly string[] | null;
  onboardingScopes?: readonly "text-inference"[];
  /** Optional model-provider auth profile id that can satisfy this web provider without a tool-specific API key. */
  authProviderId?: string;
  /** Optional note shown before credential collection for provider-specific prerequisites. */
  credentialNote?: string;
  runSetup?: (ctx: WebSearchProviderSetupContext) => ZavorthConfig | Promise<ZavorthConfig>;
  resolveRuntimeMetadata?: (
    ctx: Omit<WebSearchProviderContext, "agentDir"> & {
      resolvedCredential?: {
        value?: string;
        source: WebSearchCredentialResolutionSource;
        fallbackEnvVar?: string;
      };
    },
  ) => Partial<RuntimeWebSearchMetadata> | Promise<Partial<RuntimeWebSearchMetadata>>;
  createTool: (ctx: WebSearchProviderContext) => WebSearchProviderToolDefinition | null;
};

export type PluginWebSearchProviderEntry = WebSearchProviderPlugin & {
  pluginId: string;
};

export type WebFetchProviderPlugin = WebProviderPluginBase & {
  resolveRuntimeMetadata?: (
    ctx: WebFetchProviderContext & {
      resolvedCredential?: {
        value?: string;
        source: WebFetchCredentialResolutionSource;
        fallbackEnvVar?: string;
      };
    },
  ) => Partial<RuntimeWebFetchMetadata> | Promise<Partial<RuntimeWebFetchMetadata>>;
  createTool: (ctx: WebFetchProviderContext) => WebFetchProviderToolDefinition | null;
};

export type PluginWebFetchProviderEntry = WebFetchProviderPlugin & {
  pluginId: string;
};
