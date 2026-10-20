import type { WebhookGatewayOptions } from '../../../../gateways/WebhookGateway.js';
import type { SurfacePlatformDescriptor } from '../../../../gateways/ChannelGatewayRegistry.js';
import type { ChannelPluginManifest } from './ChannelPluginManifest.js';/**
 * ChannelPluginContract (Phase P8/S0) — the full plugin assembly a channel
 * contributes: a validated manifest (identity + honest capabilities), a
 * transport module (factories + configuration predicate), and optional
 * lifecycle hooks and command surface.
 *
 * Layering law: this contract lives in the application layer and is consumed
 * by the infrastructure registry. Transports import it to define themselves;
 * the core consumes it polymorphically and never names a channel.
 */

/**
 * Transport module: data + factories, never a class import. Structurally
 * compatible with the legacy IChannelGatewayModule so migrated plugins slot
 * into every existing consumer without adapters.
 */
/** Structural port over the shared surface platform descriptor (optional plugin extension). */
export interface ChannelPluginModule {
  /** The channel's SurfacePlatformDescriptor (readiness probes, sensory modalities). */
  descriptor?: SurfacePlatformDescriptor;
  /** Legacy gateway constructor (heterogeneous; enriched by the shared factory). */
  createGateway(options: WebhookGatewayOptions): unknown;
  /**
   * Optional surface-gateway factory for the orchestrator-driven surface
   * runtime. Receives a construction context ({ coreOrchestrator, foundation,
   * supervisor }) and returns a duck-typed surface gateway.
   */
  createSurfaceGateway?(context: unknown): unknown;
  /** Honest configuration predicate: can this plugin run with current config? */
  isConfigured(): boolean;
}

/**
 * Optional lifecycle hooks. The registry invokes them best-effort; a throwing
 * hook is isolated and logged — one plugin's hook never breaks the boot of
 * another plugin.
 */
export interface ChannelPluginHooks {
  /** Called once after the plugin's gateway is constructed. */
  onReady?: () => void | Promise<void>;
  /** Called on plugin-level failures (construction, start). */
  onError?: (error: unknown) => void | Promise<void>;
}

/**
 * Opt-in command surface: commands the plugin answers directly, before the
 * central command plane. Keeping it opt-in and declared prevents transports
 * from accumulating private business logic — the S1 law.
 */
export interface ChannelPluginCommandSurface {
  commands: ReadonlyArray<{
    /** Slash-style name without the leading slash (e.g. "status"). */
    name: string;
    description: string;
  }>;
}

/** The full plugin assembly handed to the unified registry. */
export interface ChannelPlugin {
  readonly manifest: ChannelPluginManifest;
  readonly module: ChannelPluginModule;
  readonly hooks?: ChannelPluginHooks;
  readonly commandSurface?: ChannelPluginCommandSurface;
}

/** Normalization options for the plugin factory. */
export interface DefineChannelPluginOptions {
  manifest: unknown;
  module: ChannelPluginModule;
  hooks?: ChannelPluginHooks;
  commandSurface?: ChannelPluginCommandSurface;
}
