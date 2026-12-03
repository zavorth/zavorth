import type { WebhookGatewayOptions } from '../../../../infrastructure/gateway/src/gateways/WebhookGateway.js';
import type { SurfacePlatformDescriptor } from '../../infrastructure/gateway/ChannelGatewayRegistry.js';
import type {
  SurfaceAffordanceId,
  SurfaceAffordanceMap,
  SurfaceProfile,
  SurfaceProfilePresetId,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import type { SurfaceRenderTarget } from '../../../../contracts/surface/SurfaceResponseContract.js';
import type { ChannelCapabilityNativeMode } from '../../../../contracts/channel/ChannelCapabilityContract.js';
import type { ChannelCapabilityProbeFn } from '../capabilities/ChannelCapabilityEvidenceStore.js';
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
/** The repair diagnosis vocabulary every channel speaks. */
export type ChannelRepairStatus = 'not_applicable' | 'healthy' | 'attention';

export interface ChannelRepairReport {
  status: ChannelRepairStatus;
  summary: string;
  recommendedActions: string[];
  nextStep: string | null;
}

/**
 * The plugin-owned repair policy — the channel's "doctor on call".
 * Every channel (current or future) is born with repair diagnostics by
 * declaring this in its plugin module; the central harness consults the
 * registry and never imports a channel's internals. No channel is special:
 * Discord's bespoke flow became the reference implementation of THIS
 * contract, and any new package gets the same doctor by declaring it.
 */
export interface ChannelRepairPolicy {
  /** Inspects the channel's runtime snapshot and returns the diagnosis. */
  inspect(snapshot?: unknown): ChannelRepairReport;
}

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
  /** The channel's repair policy — the central doctor consults this. */
  repairPolicy?: ChannelRepairPolicy;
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
  /**
   * Surface declaration: what this channel can RENDER. When present, the
   * adoption pipeline registers the profile and adopts every affordance as
   * declared evidence at registration time — a channel is born fed, with no
   * manual wiring step. When absent the channel adopts the surface profile
   * already registered for its id (or the neutral structured-text surface),
   * so capability adoption is never skipped.
   */
  readonly surface?: ChannelPluginSurfaceDeclaration;
  /**
   * Optional live, read-only capability probe contributed by the plugin.
   * Registered and run once at adoption (best-effort); readings become
   * 'probed' evidence. Only the layer that owns a live client can provide
   * one — plugins that cannot introspect declare nothing and their declared
   * evidence stays honest.
   */
  readonly capabilityProbe?: ChannelCapabilityProbeFn;
}

/**
 * Declarative surface profile contribution. Every field is a declaration,
 * never a channel name: the adoption pipeline derives the profile from it and
 * the core never consults a per-channel table.
 */
export interface ChannelPluginSurfaceDeclaration {
  readonly preset?: SurfaceProfilePresetId;
  readonly affordances?: SurfaceAffordanceMap;
  readonly limits?: Partial<SurfaceProfile['limits']>;
  readonly fallbackOrder?: readonly SurfaceAffordanceId[];
  readonly renderTarget?: SurfaceRenderTarget | string;
  readonly nativeMode?: ChannelCapabilityNativeMode;
  readonly metadata?: Record<string, unknown>;
}

/** Normalization options for the plugin factory. */
export interface DefineChannelPluginOptions {
  manifest: unknown;
  module: ChannelPluginModule;
  hooks?: ChannelPluginHooks;
  commandSurface?: ChannelPluginCommandSurface;
  surface?: ChannelPluginSurfaceDeclaration;
  capabilityProbe?: ChannelCapabilityProbeFn;
}
