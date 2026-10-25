/**
 * Signal capability descriptor declaration.
 *
 * Signal owns its platform capability description: readiness, transport,
 * env keys, and operator notes. The platform capability service consults
 * this declaration by channel id and never names the channel.
 */

import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeSignalCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const status = runtime.readPlannedChannelRuntimeStatus(runtime.envValue('SIGNAL_STATUS_FILE'));
  const enabled = runtime.envBoolean('SIGNAL_ENABLED')
    || Boolean(runtime.envValue('SIGNAL_CLI_PATH') || runtime.envValue('SIGNAL_JSONRPC_URL') || status?.enabled);
  const allowedRecipients = runtime.envList('SIGNAL_ALLOWED_RECIPIENTS');
  const accountConfigured = Boolean(runtime.envValue('SIGNAL_ACCOUNT_NUMBER') || status?.providerConfigured);
  const bridgeConfigured = Boolean(runtime.envValue('SIGNAL_CLI_PATH') || runtime.envValue('SIGNAL_JSONRPC_URL') || status?.started);
  const configured = enabled || accountConfigured || allowedRecipients.length > 0 || bridgeConfigured;
  const ready = Boolean(
    enabled
    && accountConfigured
    && bridgeConfigured
    && allowedRecipients.length > 0
    && status?.started !== false
    && !status?.lastError,
  );

  return {
    platform: 'signal',
    implementationState: configured ? 'partial' : 'planned',
    readiness: ready ? 'ready' : configured ? 'partial' : 'planned',
    configured,
    transport: configured ? 'bridge' : 'planned',
    envKeys: [
      'SIGNAL_ENABLED',
      'SIGNAL_TRANSPORT',
      'SIGNAL_CLI_PATH',
      'SIGNAL_JSONRPC_URL',
      'SIGNAL_ACCOUNT_NUMBER',
      'SIGNAL_ALLOWED_RECIPIENTS',
      'SIGNAL_OUTBOX_DIR',
      'SIGNAL_STATUS_FILE',
    ],
    notes: configured
      ? [
          'Signal is treated as a local bridge via signal-cli/JSON-RPC, with an unofficial external dependency.',
          accountConfigured ? 'Dedicated Signal account was configured or confirmed by the snapshot.'
            : 'Configure SIGNAL_ACCOUNT_NUMBER before accepting real messages.',
          bridgeConfigured ? 'signal-cli/JSON-RPC bridge has enough hints for local doctor.'
            : 'Configure SIGNAL_CLI_PATH or SIGNAL_JSONRPC_URL to activate the bridge.',
          allowedRecipients.length > 0
            ? `Active recipient rollout for ${allowedRecipients.length} Signal recipient(s).`
            : 'Configure SIGNAL_ALLOWED_RECIPIENTS before enabling send or inbound.',
          status?.lastError ? `Latest Signal runtime error: ${status.lastError}`
            : 'Use local doctor before expanding rollout because Signal does not expose an official Bot API.',
        ]
      : [
          'Signal is an executable Channel Mesh path through a local signal-cli bridge.',
          'Prepare a dedicated account, signal-cli daemon/JSON-RPC, and allowlist before enabling.',
        ],
  };
}
