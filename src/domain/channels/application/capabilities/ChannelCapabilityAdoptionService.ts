import {
  SURFACE_AFFORDANCE_IDS,
  type RegisterSurfaceProfileInput,
  type SurfaceAffordanceId,
  type SurfaceProfile,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import { resolveChannelSurfaceOps } from '../surface-ports/ChannelSurfaceOpsResolver.js';
import type { ChannelSurfaceOpsPort } from '../surface-ports/ChannelSurfaceOpsPort.js';
import type {
  ChannelCapabilityEvidenceStore,
  ChannelCapabilityProbeFn,
} from './ChannelCapabilityEvidenceStore.js';
import { ChannelCapabilityEvidenceStore as EvidenceStore } from './ChannelCapabilityEvidenceStore.js';
import type { ChannelPlugin } from '../plugins/ChannelPluginContract.js';
import { logger } from '../../../../logger.js';

/**
 * ChannelCapabilityAdoptionService — registration IS adoption.
 *
 * Every channel plugin is born fed: at registration this service derives the
 * channel's surface profile from the plugin's own declaration (no per-channel
 * table, no channel-name branch), records the complete declared affordance
 * set as evidence, and registers the plugin's live probe (when it declares
 * one). The probe runs once at load, best-effort, and its readings become
 * 'probed' evidence. A brand-new channel needs only its plugin declaration —
 * there is no manual wiring step.
 *
 * Failure policy: adoption never takes the boot down. A rejected surface
 * declaration is reported as a receipt warning and registration proceeds with
 * the profile the channel already resolves to; a failing probe writes nothing
 * and is logged with context. Honest evidence beats a broken boot.
 */

/** Structural port over the evidence store (injectable in tests). */
export interface CapabilityAdoptionEvidencePort {
  recordEvidence(record: {
    readonly channelId: string;
    readonly chatId?: string | null;
    readonly affordanceId: SurfaceAffordanceId;
    readonly source: 'declared';
    readonly available: boolean;
    readonly reason?: string | null;
    readonly confidence?: number;
  }): void;
  registerCapabilityProbe(channelId: string, probe: ChannelCapabilityProbeFn): boolean;
  hasCapabilityProbe(channelId: string): boolean;
  probeChannelCapabilities(channel: string, chatId?: string | null): Promise<unknown>;
}

export interface ChannelCapabilityAdoptionReceipt {
  readonly channelId: string;
  readonly profileId: string;
  readonly preset: string;
  readonly declaredAffordances: number;
  readonly declaredAvailable: number;
  readonly probeRegistered: boolean;
  readonly adoptedAt: string;
  readonly warnings: readonly string[];
}

export interface ChannelCapabilityProbeDispatch {
  readonly channelId: string;
  readonly ok: boolean;
  readonly detail: string;
}

export interface ChannelCapabilityAdoptionOptions {
  readonly evidenceStore?: CapabilityAdoptionEvidencePort;
  readonly surfaceOps?: ChannelSurfaceOpsPort;
  readonly now?: () => Date;
}

export class ChannelCapabilityAdoptionService {
  private readonly evidenceStore: CapabilityAdoptionEvidencePort;
  private readonly surfaceOps: ChannelSurfaceOpsPort;
  private readonly now: () => Date;

  public constructor(options: ChannelCapabilityAdoptionOptions = {}) {
    this.evidenceStore = options.evidenceStore ?? EvidenceStore.getInstance();
    this.surfaceOps = options.surfaceOps ?? resolveChannelSurfaceOps();
    this.now = options.now ?? (() => new Date());
  }

  /**
   * Adopts a plugin at registration: registers/reuses its surface profile and
   * records the complete declared affordance set. Synchronous by design — the
   * declared truth must exist before the first message can be rendered.
   */
  public adopt(plugin: ChannelPlugin): ChannelCapabilityAdoptionReceipt {
    const channelId = String(plugin.manifest.id || '').trim().toLowerCase();
    const warnings: string[] = [];

    const profile = this.resolveAdoptableProfile(plugin, channelId, warnings);
    let declaredAvailable = 0;

    for (const affordanceId of SURFACE_AFFORDANCE_IDS) {
      const available = this.surfaceOps.isAffordanceEnabled(profile, affordanceId);
      if (available) {
        declaredAvailable += 1;
      }
      this.evidenceStore.recordEvidence({
        channelId,
        affordanceId,
        source: 'declared',
        available,
        reason: `declared by ${plugin.manifest.label} surface profile "${profile.id}"`,
      });
    }

    let probeRegistered = false;
    if (plugin.capabilityProbe) {
      try {
        this.evidenceStore.registerCapabilityProbe(channelId, plugin.capabilityProbe);
        probeRegistered = true;
      } catch (error: unknown) {
        warnings.push(`capability probe registration failed: ${describeError(error)}`);
      }
    }

    const receipt: ChannelCapabilityAdoptionReceipt = {
      channelId,
      profileId: profile.id,
      preset: profile.preset,
      declaredAffordances: SURFACE_AFFORDANCE_IDS.length,
      declaredAvailable,
      probeRegistered,
      adoptedAt: this.now().toISOString(),
      warnings,
    };

    logger.info('[ChannelCapabilityAdoption] plugin adopted at registration', {
      channelId: receipt.channelId,
      profileId: receipt.profileId,
      declaredAffordances: receipt.declaredAffordances,
      declaredAvailable: receipt.declaredAvailable,
      probeRegistered: receipt.probeRegistered,
      warnings: receipt.warnings,
    });
    return receipt;
  }

  /**
   * Runs the plugin's registered probe once at load (best-effort). Returns a
   * dispatch record so callers/tests can observe the outcome; a failure is
   * logged with context and leaves the declared evidence untouched.
   */
  public async probeAtLoad(channelId: string): Promise<ChannelCapabilityProbeDispatch> {
    const normalized = String(channelId || '').trim().toLowerCase();
    if (!this.evidenceStore.hasCapabilityProbe(normalized)) {
      return { channelId: normalized, ok: true, detail: 'no live probe declared; declared evidence stands' };
    }
    try {
      const readings = await this.evidenceStore.probeChannelCapabilities(normalized);
      const count = Array.isArray(readings) ? readings.length : 0;
      return { channelId: normalized, ok: true, detail: `${count} affordance(s) resolved from live probe` };
    } catch (error: unknown) {
      const detail = `live probe at load failed: ${describeError(error)}`;
      logger.warn('[ChannelCapabilityAdoption] probe at load failed; declared evidence stands', {
        channelId: normalized,
        error: describeError(error),
      });
      return { channelId: normalized, ok: false, detail };
    }
  }

  private resolveAdoptableProfile(
    plugin: ChannelPlugin,
    channelId: string,
    warnings: string[],
  ): SurfaceProfile {
    const declaration = plugin.surface;
    if (declaration) {
      const input: RegisterSurfaceProfileInput = {
        id: channelId,
        label: plugin.manifest.label,
        ...(declaration.preset ? { preset: declaration.preset } : {}),
        ...(declaration.affordances || declaration.limits || declaration.renderTarget
          || declaration.nativeMode || declaration.metadata
          ? {
              overrides: {
                ...(declaration.affordances ? { affordances: declaration.affordances } : {}),
                ...(declaration.limits ? { limits: declaration.limits } : {}),
                ...(declaration.renderTarget ? { renderTarget: declaration.renderTarget } : {}),
                ...(declaration.nativeMode ? { nativeMode: declaration.nativeMode } : {}),
                ...(declaration.metadata ? { metadata: declaration.metadata } : {}),
              },
            }
          : {}),
      };
      try {
        return this.surfaceOps.registerProfile(input);
      } catch (error: unknown) {
        warnings.push(`surface declaration rejected (${describeError(error)}); adopting the profile already registered for this id`);
      }
    }
    return this.surfaceOps.resolveProfileForChannel(channelId);
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
