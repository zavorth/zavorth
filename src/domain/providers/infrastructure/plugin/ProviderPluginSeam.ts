/**
 * Public provider plugin seam.
 *
 * A future provider plugs in by registering metadata + an implementation
 * factory — it never edits surfaces, catalogs or the core. The canonical
 * runtime consumes registrations through three integration points:
 *
 *  1. `ProviderFactory.create` instantiates the plugin's own client/protocol
 *     (wrapped with the same egress guard + emulation decorator as every
 *     other provider);
 *  2. the canonical route resolver reads plugin metadata for protocol,
 *     endpoint, credential ref and capability overrides;
 *  3. `LlmRuntimeService.isProviderAvailable` trusts plugin self-declared
 *     availability (plugins own their client; the runtime owns policy).
 *
 * Credentials are referenced by env-var NAME only (`credentialEnv`) — the
 * runtime never receives secret values through this seam.
 */

import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';
import { providerCatalogRegistry } from '../../catalog/ProviderCatalogRegistry.js';
import type { ProviderProtocol, ToolCallingMode } from '../../../../contracts/runtime/model/index.js';
import { ProviderFactory } from '../adapters/ProviderFactory.js';
import { resolveProviderModalities } from './ProviderModalityResolver.js';

export type ProviderPluginCapabilities = {
  chat?: boolean;
  tools?: boolean;
  streaming?: boolean;
  vision?: boolean;
  visionToolMessages?: boolean;
  reasoning?: boolean;
  promptCaching?: boolean;
  structuredOutput?: boolean;
};

/** Modalities a provider can expose beyond the default chat binding. */
export type ProviderModality =
  | 'chat'
  | 'image'
  | 'video'
  | 'speech'
  | 'transcription'
  | 'embedding';

/** Input kinds a modality binding accepts. */
export type ProviderInputKind = 'text' | 'image' | 'audio' | 'video' | 'file';

/** Delivery shape: single response, streamed response, or asynchronous job. */
export type ProviderDeliveryMode = 'sync' | 'stream' | 'job';

/**
 * Declarative binding of one provider modality to one wire protocol.
 * Unset fields inherit the plugin-level defaults and per-modality conventions
 * (video defaults to `job`, transcription accepts audio/file, and so on).
 */
export type ProviderModalityBinding = {
  modality: ProviderModality;
  /** Wire protocol serving this modality. */
  protocol: ProviderProtocol;
  baseUrl?: string | null;
  defaultModel?: string;
  inputs?: ProviderInputKind[];
  delivery?: ProviderDeliveryMode;
  streaming?: boolean;
};

export type ProviderPluginMetadata = {
  /** Unique provider id (lowercase, used on every route/receipt). */
  id: string;
  label: string;
  /** Alternate ids surfaced to the introspection registry. */
  aliases?: string[];
  /** Wire protocol the plugin's client speaks. */
  protocol: ProviderProtocol;
  /** http(s) endpoint for route resolution; null for URL-less bespoke clients. */
  baseUrl: string | null;
  /**
   * Env-var NAME holding the credential (remote providers). Null/absent means
   * a local or credential-free provider — the route carries an empty ref.
   */
  credentialEnv: string | null;
  defaultModel: string;
  /** Capability overrides the resolver honors verbatim. */
  capabilities?: ProviderPluginCapabilities;
  /**
   * Declarative modality bindings (chat, image, video, speech, transcription,
   * embedding). Absent means a single chat binding derived from the fields
   * above — every plugin from before this field stays valid unchanged.
   */
  modalities?: ProviderModalityBinding[];
  /** Tool-calling mode override (native/emulated/unknown). */
  toolCalling?: ToolCallingMode;
  /** Streaming reach override: 'native' or 'unsupported'. */
  streamingMode?: 'native' | 'unsupported';
  sandboxProfile?: string | null;
  permissions?: readonly unknown[];
  secretRef?: string | null;
};

export type ProviderPluginContext = {
  baseUrl: string | null;
  /** Env-var NAME — the plugin resolves the value itself, never the runtime. */
  credentialEnv: string | null;
  /** Model requested for the route (non-secret); plugins may ignore it. */
  modelName?: string | null;
};

export type ProviderPlugin = {
  metadata: ProviderPluginMetadata;
  /** Builds the plugin's own client/protocol implementation. */
  createProvider: (context: ProviderPluginContext) => ILlmProvider;
  /**
   * Self-declared availability (credential presence, feature flag). When
   * omitted the plugin is assumed available; the runtime still owns policy.
   */
  isAvailable?: () => boolean;
};

class ProviderPluginRegistry {
  private readonly plugins = new Map<string, ProviderPlugin>();

  public register(plugin: ProviderPlugin): void {
    const id = String(plugin.metadata?.id || '').trim().toLowerCase();
    if (!id) {
      throw new Error('Provider plugin requires a non-empty metadata.id.');
    }
    if (typeof plugin.createProvider !== 'function') {
      throw new Error(`Provider plugin "${id}" requires a createProvider factory.`);
    }
    // Fail fast: a plugin with invalid modality declarations never reaches
    // route resolution, so the error surfaces at registration instead.
    resolveProviderModalities(plugin.metadata);
    this.plugins.set(id, plugin);
    // Catalog registration (via the factory so the fuzzy resolver reindexes and
    // provider caches reset) lets provider-name normalization and registry
    // lookups resolve plugin ids exactly like built-ins. Curated catalog
    // entries win: an ephemeral registration would downgrade them to custom
    // and shadow their runtime metadata; the route resolver still prefers the
    // plugin's own protocol from this seam's metadata.
    const catalogEntry = providerCatalogRegistry.get(id);
    if (!catalogEntry || catalogEntry.custom) {
      ProviderFactory.registerEphemeralCustomProvider({
        id,
        name: plugin.metadata.label || id,
        baseUrl: plugin.metadata.baseUrl || '',
        apiKeyEnv: plugin.metadata.credentialEnv || '',
        defaultModel: plugin.metadata.defaultModel,
      });
    }
  }

  public get(id: string): ProviderPlugin | null {
    return this.plugins.get(String(id || '').trim().toLowerCase()) ?? null;
  }

  public has(id: string): boolean {
    return this.plugins.has(String(id || '').trim().toLowerCase());
  }

  public list(): ProviderPlugin[] {
    return Array.from(this.plugins.values());
  }

  public unregister(id: string): boolean {
    const normalized = String(id || '').trim().toLowerCase();
    const removed = this.plugins.delete(normalized);
    const entry = providerCatalogRegistry.get(normalized);
    if (entry?.custom) {
      ProviderFactory.unregisterCustomProvider(normalized);
    }
    return removed;
  }

  public clear(): void {
    for (const plugin of this.plugins.values()) {
      const id = String(plugin.metadata.id || '').trim().toLowerCase();
      const entry = providerCatalogRegistry.get(id);
      if (entry?.custom) {
        ProviderFactory.unregisterCustomProvider(id);
      }
    }
    this.plugins.clear();
  }
}

const registry = new ProviderPluginRegistry();

/** Public seam: the only supported way to add a provider without core changes. */
export class ProviderPluginSeam {
  public static register(plugin: ProviderPlugin): void {
    registry.register(plugin);
  }

  public static get(id: string): ProviderPlugin | null {
    return registry.get(id);
  }

  public static has(id: string): boolean {
    return registry.has(id);
  }

  public static list(): ProviderPlugin[] {
    return registry.list();
  }

  public static unregister(id: string): boolean {
    return registry.unregister(id);
  }

  public static resetForTests(): void {
    registry.clear();
  }
}

/** Internal accessor for the runtime integration points. */
export function getProviderPlugin(id: string): ProviderPlugin | null {
  return registry.get(id);
}
