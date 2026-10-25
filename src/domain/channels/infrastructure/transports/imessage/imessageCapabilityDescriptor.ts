/**
 * iMessage capability descriptor declaration.
 *
 * iMessage owns its platform capability description: readiness,
 * transport, env keys, and operator notes. The platform capability
 * service consults this declaration by channel id and never names the
 * channel.
 */

import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeIMessageCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const status = runtime.readPlannedChannelRuntimeStatus(runtime.envValue('IMESSAGE_STATUS_FILE'));
  const enabled = runtime.envBoolean('IMESSAGE_ENABLED') || Boolean(status?.enabled);
  const allowedRecipients = runtime.envList('IMESSAGE_ALLOWED_RECIPIENTS');
  const bridgeConfigured = Boolean(
    runtime.envValue('IMESSAGE_NODE_ID')
    || runtime.envValue('IMESSAGE_BRIDGE_SCRIPT')
    || status?.started,
  );
  const macHostReady = status?.platform === 'darwin' || (process.platform === 'darwin' && bridgeConfigured);
  const configured = enabled || bridgeConfigured || allowedRecipients.length > 0;
  const ready = Boolean(
    enabled
    && bridgeConfigured
    && macHostReady
    && allowedRecipients.length > 0
    && status?.started !== false
    && !status?.lastError,
  );

  return {
    platform: 'imessage',
    implementationState: configured ? 'partial' : 'planned',
    readiness: ready ? 'ready' : configured ? 'partial' : 'planned',
    configured,
    transport: configured ? 'bridge' : 'planned',
    envKeys: [
      'IMESSAGE_ENABLED',
      'IMESSAGE_BRIDGE_MODE',
      'IMESSAGE_NODE_ID',
      'IMESSAGE_BRIDGE_SCRIPT',
      'IMESSAGE_ALLOWED_RECIPIENTS',
      'IMESSAGE_READ_ONLY',
      'IMESSAGE_OUTBOX_DIR',
      'IMESSAGE_STATUS_FILE',
    ],
    notes: configured
      ? [
          'iMessage is treated as an experimental Mac bridge via Node Mesh/macOS, not as a public server-side API.',
          macHostReady ? 'macOS host confirmed by snapshot or local runtime.'
            : 'A macOS Node Host still needs confirmation before sending messages.',
          allowedRecipients.length > 0
            ? `Active recipient rollout for ${allowedRecipients.length} iMessage contact(s).`
            : 'Configure IMESSAGE_ALLOWED_RECIPIENTS before leaving read-only mode.',
          runtime.envBoolean('IMESSAGE_READ_ONLY', true) ? 'Read-only mode remains the safe default for the bridge.'
            : 'Sending was enabled by env; keep approval/trust per recipient.',
          status?.lastError ? `Latest iMessage runtime error: ${status.lastError}`
            : 'Use explicit approval before any bridge send.',
        ]
      : [
          'iMessage is an executable experimental Mac bridge path through Node Mesh.',
          'Start a macOS Node Host, keep read-only initially, and configure recipient allowlist.',
        ],
  };
}
