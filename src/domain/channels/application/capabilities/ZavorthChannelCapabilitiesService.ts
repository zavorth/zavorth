/**
 * ChannelCapabilitiesService — presentation capabilities derived from adopted
 * channels.
 *
 * There is no per-channel table here: every capability is projected from the
 * channel's own adopted surface profile (registration adopts plugin
 * declarations). A channel whose plugin has not been adopted falls back to the
 * safe unknown profile until it registers; custom channels may still override
 * at runtime via register().
 */

import {
  findSurfaceProfileForChannel,
  isAffordanceEnabled,
  listSurfaceProfiles,
} from '../../../surface/application/surface-affordance/SurfaceProfileRegistry.js';
import { surfaceProfileToLegacySupport } from '../../../surface/application/surface-affordance/channelCapabilityBridge.js';
import type { SurfaceProfile } from '../../../../contracts/surface/SurfaceAffordanceContract.js';

export interface ChannelCapabilities {
  /** Channel identifier (e.g., 'telegram', 'whatsapp', 'discord'). */
  id: string;

  /** Human-readable channel name. */
  label: string;

  /** Whether the channel supports Markdown formatting. */
  supportsMarkdown: boolean;

  /** Whether the channel supports inline buttons / quick replies. */
  supportsButtons: boolean;

  /** Whether the channel supports rich embeds (cards with title, description, color). */
  supportsRichEmbeds: boolean;

  /** Maximum characters per single message. 0 = no limit. */
  maxMessageLength: number;

  /** Maximum number of buttons per message. 0 = no buttons. */
  maxButtonsPerMessage: number;
}

const FALLBACK_CAPABILITIES: ChannelCapabilities = {
  id: 'unknown',
  label: 'Unknown Channel',
  supportsMarkdown: false,
  supportsButtons: false,
  supportsRichEmbeds: false,
  maxMessageLength: 4096,
  maxButtonsPerMessage: 0,
};

/**
 * Project the channel's own adopted surface declaration into the presentation
 * capability shape. The projection reads declared affordances and limits —
 * never a channel name — so a channel that declares a capability claims it
 * everywhere at once.
 */
function capabilitiesFromSurface(id: string, surface: SurfaceProfile): ChannelCapabilities {
  const support = surfaceProfileToLegacySupport(surface);
  return {
    id,
    label: surface.label,
    supportsMarkdown: support.safeMarkdown,
    supportsButtons: support.buttons,
    supportsRichEmbeds: isAffordanceEnabled(surface, 'rich_embed_card'),
    maxMessageLength: surface.limits.maxTextLength,
    maxButtonsPerMessage: surface.limits.maxButtons,
  };
}

export class ZavorthChannelCapabilitiesService {
  /** Runtime overrides registered on top of the adopted declarations. */
  private readonly overrides = new Map<string, ChannelCapabilities>();

  /**
   * Register or update capabilities for a channel.
   * Allows custom channels to declare their own capabilities at runtime.
   */
  public register(capabilities: ChannelCapabilities): void {
    this.overrides.set(capabilities.id, capabilities);
  }

  /**
   * Get capabilities for a channel: the runtime override, else the channel's
   * adopted surface declaration, else the safe unknown fallback.
   */
  public get(channelId: string): ChannelCapabilities {
    const override = this.overrides.get(channelId);
    if (override) {
      return override;
    }
    const surface = findSurfaceProfileForChannel(channelId);
    if (!surface) {
      return { ...FALLBACK_CAPABILITIES, id: channelId };
    }
    return capabilitiesFromSurface(channelId, surface);
  }

  /**
   * Check if a specific capability is supported by a channel.
   */
  public supports(channelId: string, capability: keyof ChannelCapabilities): boolean {
    const caps = this.get(channelId);
    const value = caps[capability];
    return typeof value === 'boolean' ? value : false;
  }

  /**
   * Get the maximum message length for a channel. 0 means no limit.
   */
  public getMaxMessageLength(channelId: string): number {
    return this.get(channelId).maxMessageLength;
  }

  /**
   * List all channel IDs: runtime overrides plus every adopted profile id.
   */
  public listChannelIds(): string[] {
    const ids = new Set<string>(this.overrides.keys());
    for (const profile of listSurfaceProfiles()) {
      ids.add(profile.id);
    }
    return Array.from(ids);
  }

  /**
   * Check if a channel is known: registered as an override or adopted.
   */
  public has(channelId: string): boolean {
    return this.overrides.has(channelId) || findSurfaceProfileForChannel(channelId) !== null;
  }

  /**
   * Remove a runtime override. Adopted declarations are owned by their
   * plugins and cannot be unregistered here.
   */
  public unregister(channelId: string): boolean {
    return this.overrides.delete(channelId);
  }
}

let globalCapabilitiesService: ZavorthChannelCapabilitiesService | null = null;

export function getChannelCapabilitiesService(): ZavorthChannelCapabilitiesService {
  if (!globalCapabilitiesService) {
    globalCapabilitiesService = new ZavorthChannelCapabilitiesService();
  }
  return globalCapabilitiesService;
}
