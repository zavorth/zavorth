/**
 * Instagram capability descriptor declaration.
 *
 * Instagram owns its platform capability description: readiness,
 * transport, env keys, and operator notes. The platform capability
 * service consults this declaration by channel id and never names the
 * channel.
 */

import { config } from '../../../../../shared/config/index.js';
import { LEGACY_LOCAL_MODE } from '../../capability-descriptor/ChannelCapabilityDescriptorSupport.js';
import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeInstagramCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const provider = String(config.instagramProvider || 'local').trim().toLowerCase();
  const metaSelected = provider === 'meta-messaging';
  const allowedRecipients = runtime.envList('INSTAGRAM_ALLOWED_RECIPIENT_IDS');
  const status = runtime.readPlannedChannelRuntimeStatus(runtime.envValue('INSTAGRAM_STATUS_FILE') || config.instagramStatusFile);
  const providerConfigured = Boolean(
    runtime.envValue('INSTAGRAM_BUSINESS_ACCOUNT_ID')
    && runtime.envValue('INSTAGRAM_ACCESS_TOKEN')
    && runtime.envValue('INSTAGRAM_WEBHOOK_VERIFY_TOKEN'),
  ) || status?.providerConfigured === true;
  const configured = Boolean(
    config.instagramEnabled
    || metaSelected
    || providerConfigured
    || allowedRecipients.length > 0
    || status?.enabled
  );
  const runtimeReady = Boolean(
    status
    && status.enabled
    && status.started
    && status.recipientsConfigured > 0
    && !status.lastError
  );
  const policyReady = allowedRecipients.length > 0;

  return {
    platform: 'instagram',
    implementationState: metaSelected ? 'full' : configured ? 'partial' : 'planned',
    readiness: runtimeReady && policyReady && (metaSelected || status?.mode === LEGACY_LOCAL_MODE || status?.mode === 'local') ? 'ready'
      : configured ? 'partial'
        : 'planned',
    configured,
    transport: metaSelected ? 'webhook' : configured ? 'local' : 'planned',
    envKeys: [
      'INSTAGRAM_ENABLED',
      'INSTAGRAM_PROVIDER',
      'INSTAGRAM_GRAPH_API_VERSION',
      'INSTAGRAM_BUSINESS_ACCOUNT_ID',
      'INSTAGRAM_ACCESS_TOKEN',
      'INSTAGRAM_WEBHOOK_VERIFY_TOKEN',
      'INSTAGRAM_ALLOWED_RECIPIENT_IDS',
      'INSTAGRAM_OUTBOX_DIR',
      'INSTAGRAM_STATUS_FILE',
    ],
    notes: configured
      ? [
          metaSelected
            ? providerConfigured
              ? runtimeReady ? 'Instagram Messaging API is configured and the runtime has confirmed webhook/outbound through Meta Graph.'
                : 'Instagram Messaging API was selected as the target provider and has minimum credentials for webhook/outbound.'
              : 'Instagram Messaging API was selected as the target provider, but business account id, access token, or verify token is missing.'
            : 'Instagram remains in supervised local mode until official Meta credentials are connected.',
          runtimeReady ? 'Instagram runtime is healthy and accepts controlled outbound tests for allowed recipients.'
            : 'Instagram has runtime hints, but still depends on policy, webhook, or final bootstrap.',
          policyReady ? `Active Instagram recipient rollout for ${allowedRecipients.length} recipient(s).`
            : 'Configure INSTAGRAM_ALLOWED_RECIPIENT_IDS before promising operational broadcast in the mesh.',
          metaSelected ? 'Use the Meta Instagram Messaging API only with an authorized Professional/Business account and approved app.'
            : 'The local transport makes explicit that Instagram is not sending real DMs without an official provider.',
          status?.lastError ? `Latest Instagram runtime error: ${status.lastError}`
            : 'Instagram runtime is governed by webhook, allowlist, and receipts before real sending.',
        ]
      : [
          'Instagram now has a Zavorth runtime path, but remains disabled until provider and valid credentials are connected.',
          'Set INSTAGRAM_PROVIDER=meta-messaging and Meta credentials to activate webhook, outbound, and official doctor.',
        ],
  };
}
