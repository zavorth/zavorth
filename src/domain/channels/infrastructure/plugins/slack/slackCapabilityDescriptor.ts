/**
 * Slack capability descriptor declaration.
 *
 * Slack owns its platform capability description: readiness, transport,
 * env keys, and operator notes. The platform capability service consults
 * this declaration by channel id and never names the channel.
 */

import { config } from '../../../../../shared/config/index.js';
import { LEGACY_LOCAL_MODE } from '../../capability-descriptor/ChannelCapabilityDescriptorSupport.js';
import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeSlackCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const nativeConfigured = Boolean(String(config.slackBotToken || '').trim());
  const nativeSelected = nativeConfigured && config.slackTransport !== LEGACY_LOCAL_MODE && config.slackTransport !== 'local';
  const configured = Boolean(
    config.slackEnabled ||
    nativeConfigured ||
    config.slackAllowedChannelIds.length > 0 ||
    config.slackWorkspaceId,
  );
  const runtimeStatus = runtime.readSlackRuntimeStatus();
  const runtimeReady = Boolean(
    runtimeStatus &&
    runtimeStatus.enabled &&
    runtimeStatus.started &&
    runtimeStatus.recipientsConfigured > 0 &&
    !runtimeStatus.lastError,
  );
  const policyReady = config.slackAllowedChannelIds.length > 0;

  return {
    platform: 'slack',
    implementationState: nativeConfigured ? 'full' : configured ? 'partial' : 'planned',
    readiness: runtimeReady && policyReady ? 'ready' : configured ? 'partial' : 'planned',
    configured,
    transport:
      runtimeStatus?.transport === 'native'
        ? 'native'
        : nativeSelected ? 'native'
          : configured ? 'local'
            : 'planned',
    envKeys: [
      'SLACK_ENABLED',
      'SLACK_TRANSPORT',
      'SLACK_BOT_TOKEN',
      'SLACK_SIGNING_SECRET',
      'SLACK_API_BASE_URL',
      'SLACK_WORKSPACE_ID',
      'SLACK_ALLOWED_CHANNEL_IDS',
      'SLACK_OUTBOX_DIR',
      'SLACK_STATUS_FILE',
    ],
    notes: configured
      ? [
          nativeSelected
            ? runtimeReady && runtimeStatus?.mode === 'native'
              ? 'Slack native mode is configured and the runtime has confirmed real outbound through Web API.'
              : 'Slack native mode is enabled, but runtime health confirmation or final bootstrap is still missing.'
            : nativeConfigured ? 'Slack has a bot token available, but remains in supervised local mode by explicit transport choice.'
              : 'Slack remains on supervised local runtime while native mode is not forced by token.',
          runtimeReady
            ? runtimeStatus?.mode === 'native'
              ? 'Slack native outbound is healthy and can emit real messages to allowed channels.'
              : 'Slack supervised local runtime is healthy and accepts controlled outbound tests.'
            : 'Slack has runtime hints, but still depends on policy or final bootstrap.',
          policyReady ? `Active channel rollout for ${config.slackAllowedChannelIds.length} Slack channel(s).`
            : 'Configure SLACK_ALLOWED_CHANNEL_IDS before promising operational broadcast in the mesh.',
          runtimeStatus?.workspaceConfigured ? `Slack workspace configured at ${config.slackWorkspaceId || 'modo default'}.`
            : 'SLACK_WORKSPACE_ID has not been set; the supervised local runtime continues using a controlled local queue.',
          runtimeStatus?.apiBaseUrl ? `Slack Web API points to ${runtimeStatus.apiBaseUrl}.`
            : nativeSelected ? `Slack Web API points to ${config.slackApiBaseUrl}.`
              : 'No Web API endpoint configured for Slack native mode.',
          runtimeStatus?.lastError ? `Latest Slack runtime error: ${runtimeStatus.lastError}`
            : runtimeStatus?.mode === 'native'
              ? 'Slack runtime uses chat.postMessage for real delivery when the bot token is present.'
              : 'Slack runtime records controlled deliveries in the supervised local queue before a real provider is connected.',
        ]
      : [
          'Slack has a Zavorth runtime path, but remains disabled until token or configured transport is connected.',
          'Set SLACK_TRANSPORT and SLACK_BOT_TOKEN to activate native outbound and the official Slack doctor.',
        ],
  };
}
