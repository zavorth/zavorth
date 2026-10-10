/**
 * ChannelSetupGuidanceRegistry — capability-based setup guidance registry.
 *
 * Each channel adapter registers its own setup guidance at construction time.
 * Central services consult the registry by channel id and never name a
 * channel; a new channel works with zero changes to central services.
 */

import type { ChannelSetupGuidance } from './ChannelSetupGuidanceContract.js';

export class ChannelSetupGuidanceRegistry {
  private readonly guidance = new Map<string, ChannelSetupGuidance>();

  /** Register or update the setup guidance declared by a channel adapter. */
  public register(declaration: ChannelSetupGuidance): void {
    this.guidance.set(declaration.channelId, declaration);
  }

  /** Get the setup guidance declared by a channel. Returns null when undeclared. */
  public get(channelId: string): ChannelSetupGuidance | null {
    return this.guidance.get(channelId) ?? null;
  }

  /** Check whether a channel has declared setup guidance. */
  public has(channelId: string): boolean {
    return this.guidance.has(channelId);
  }

  /** List all channels that have declared setup guidance. */
  public listChannelIds(): string[] {
    return Array.from(this.guidance.keys()).sort();
  }
}

let globalSetupGuidanceRegistry: ChannelSetupGuidanceRegistry | null = null;

export function getChannelSetupGuidanceRegistry(): ChannelSetupGuidanceRegistry {
  if (!globalSetupGuidanceRegistry) {
    globalSetupGuidanceRegistry = new ChannelSetupGuidanceRegistry();
  }
  return globalSetupGuidanceRegistry;
}
