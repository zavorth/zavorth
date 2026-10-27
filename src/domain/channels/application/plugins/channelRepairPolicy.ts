import type { ChannelRepairPolicy, ChannelRepairReport } from './ChannelPluginContract.js';

/**
 * configBackedRepairPolicy — the standard doctor for config-backed channels.
 *
 * The honest three-state diagnosis every channel speaks:
 *   - not_applicable: the channel is not configured in this runtime;
 *   - attention:      configured, but degraded (a partial configuration the
 *                     operator should complete — the per-channel hook decides);
 *   - healthy:        configured and coherent.
 *
 * Central services consult these through the registry's
 * resolveChannelRepairPolicy — they never import a channel's internals.
 */
export function configBackedRepairPolicy(input: {
  channelId: string;
  isConfigured: () => boolean;
  readyHint: string;
  setupHint: string;
  /** Optional degraded detector: returns the diagnosis extras when degraded. */
  isDegraded?: () => { summary: string; nextStep: string } | null;
}): ChannelRepairPolicy {
  return {
    inspect: (): ChannelRepairReport => {
      let configured = false;
      try {
        configured = input.isConfigured() === true;
      } catch {
        configured = false;
      }
      if (!configured) {
        return {
          status: 'not_applicable',
          summary: input.setupHint,
          recommendedActions: [],
          nextStep: `zavorth channels ${input.channelId}`,
        };
      }
      let degraded: { summary: string; nextStep: string } | null = null;
      if (input.isDegraded) {
        try {
          degraded = input.isDegraded();
        } catch {
          degraded = null;
        }
      }
      if (degraded) {
        return {
          status: 'attention',
          summary: degraded.summary,
          recommendedActions: [],
          nextStep: degraded.nextStep,
        };
      }
      return {
        status: 'healthy',
        summary: input.readyHint,
        recommendedActions: [],
        nextStep: null,
      };
    },
  };
}
