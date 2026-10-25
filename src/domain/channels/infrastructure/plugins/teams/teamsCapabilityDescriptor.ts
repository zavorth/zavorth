/**
 * Teams capability descriptor declaration.
 *
 * Teams owns its platform capability description: readiness, transport,
 * env keys, and operator notes. The platform capability service consults
 * this declaration by channel id and never names the channel.
 */

import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeTeamsCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const status = runtime.readPlannedChannelRuntimeStatus(runtime.envValue('TEAMS_STATUS_FILE'));
  const enabled = runtime.envBoolean('TEAMS_ENABLED') || Boolean(status?.enabled);
  const allowedConversations = runtime.envList('TEAMS_ALLOWED_CONVERSATION_IDS');
  const credentialsConfigured = Boolean(
    runtime.envValue('TEAMS_APP_ID')
    && (runtime.envValue('TEAMS_APP_PASSWORD') || runtime.envValue('TEAMS_CLIENT_SECRET'))
    && runtime.envValue('TEAMS_TENANT_ID'),
  ) || status?.providerConfigured === true;
  const configured = enabled || credentialsConfigured || allowedConversations.length > 0;
  const ready = Boolean(
    enabled
    && credentialsConfigured
    && allowedConversations.length > 0
    && status?.started !== false
    && !status?.lastError,
  );

  return {
    platform: 'teams',
    implementationState: configured ? 'partial' : 'planned',
    readiness: ready ? 'ready' : configured ? 'partial' : 'planned',
    configured,
    transport: configured ? 'webhook' : 'planned',
    envKeys: [
      'TEAMS_ENABLED',
      'TEAMS_APP_ID',
      'TEAMS_APP_PASSWORD',
      'TEAMS_CLIENT_SECRET',
      'TEAMS_TENANT_ID',
      'TEAMS_ALLOWED_CONVERSATION_IDS',
      'TEAMS_STATUS_FILE',
    ],
    notes: configured
      ? [
          'Teams is prepared as the next corporate channel through Microsoft Graph/Bot Framework.',
          credentialsConfigured ? 'Teams app/tenant credentials are present or confirmed by the snapshot.'
            : 'Configure TEAMS_APP_ID, TEAMS_TENANT_ID, and secret before enabling real webhooks.',
          allowedConversations.length > 0
            ? `Active conversation rollout for ${allowedConversations.length} Teams conversation(s).`
            : 'Configure TEAMS_ALLOWED_CONVERSATION_IDS before opening rollout.',
          status?.lastError ? `Latest Teams runtime error: ${status.lastError}`
            : 'Use local/Graph doctor before publishing to a real tenant.',
        ]
      : [
          'Teams is mapped as a planned corporate channel after Slack.',
          'The target mode is Microsoft Graph/Bot Framework with tenant, app id, and allowed conversations.',
        ],
  };
}
