/**
 * WhatsApp capability descriptor declaration.
 *
 * WhatsApp owns its platform capability description: readiness, transport,
 * env keys, and operator notes. The platform capability service consults
 * this declaration by channel id and never names the channel.
 */

import { config } from '../../../../../config/index.js';
import { LEGACY_LOCAL_MODE } from '../../capability-descriptor/ChannelCapabilityDescriptorSupport.js';
import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../services/platform-capability/PlatformCapabilityTypes.js';

export function describeWhatsAppCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const provider = config.whatsappProvider;
  const providerConfigured =
    provider === 'cloud-api'
      ? Boolean(
          String(config.whatsappPhoneNumberId || '').trim()
          && String(config.whatsappAccessToken || '').trim()
          && String(config.whatsappWebhookVerifyToken || '').trim(),
        )
      : provider === 'baileys'
        ? Boolean(String(config.whatsappSessionDir || '').trim())
        : true;
  const configured = Boolean(
    config.whatsappEnabled ||
    provider !== LEGACY_LOCAL_MODE && provider !== 'local' ||
    config.whatsappBotToken ||
    config.whatsappAllowedChatIds.length > 0 ||
    config.whatsappSessionDir,
  );
  const runtimeStatus = runtime.readWhatsAppRuntimeStatus();
  const runtimeReady = Boolean(
    runtimeStatus &&
    runtimeStatus.enabled &&
    runtimeStatus.started &&
    runtimeStatus.recipientsConfigured > 0 &&
    !runtimeStatus.lastError,
  );
  const policyReady = config.whatsappAllowedChatIds.length > 0;
  const implementationState =
    provider === 'cloud-api'
      ? 'full'
      : configured ? 'partial'
        : 'planned';

  return {
    platform: 'whatsapp',
    implementationState,
    readiness:
      runtimeReady && policyReady && (provider === LEGACY_LOCAL_MODE || provider === 'local' || runtimeStatus?.provider === provider) ? 'ready'
        : configured ? 'partial'
          : 'planned',
    configured,
    transport: provider === 'cloud-api' ? 'webhook' : configured ? 'local' : 'planned',
    envKeys: [
      'WHATSAPP_ENABLED',
      'WHATSAPP_PROVIDER',
      'WHATSAPP_BOT_TOKEN',
      'WHATSAPP_CLOUD_API_VERSION',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      'WHATSAPP_APP_SECRET',
      'WHATSAPP_ALLOWED_CHAT_IDS',
      'WHATSAPP_SESSION_DIR',
      'WHATSAPP_OUTBOX_DIR',
      'WHATSAPP_STATUS_FILE',
    ],
    notes: configured
      ? [
          provider === 'cloud-api'
            ? providerConfigured
              ? runtimeReady && runtimeStatus?.mode === 'cloud-api'
                ? 'WhatsApp Cloud API is configured and the runtime has confirmed official inbound/outbound through the Meta webhook.'
                : 'WhatsApp Cloud API was selected as the target provider and has minimum credentials for webhook/outbound.'
              : 'WhatsApp Cloud API was selected as the target provider, but phone number id, access token, or webhook verify token is still missing.'
            : provider === 'baileys'
              ? providerConfigured ? 'WhatsApp Baileys was selected as the target provider and already has a session dir for the adapter next step.'
                : 'WhatsApp Baileys was selected as target provider, but WHATSAPP_SESSION_DIR is not defined yet.'
              : 'WhatsApp remains in supervised local mode until the official provider is connected.',
          runtimeReady
            ? runtimeStatus?.mode === 'cloud-api'
              ? 'WhatsApp Cloud API is healthy and can receive webhook events and send real messages to allowed chats.'
              : 'WhatsApp supervised local runtime is healthy and accepts controlled outbound tests.'
            : 'WhatsApp has runtime hints, but still depends on policy or final bootstrap.',
          policyReady ? `Active WhatsApp chat rollout for ${config.whatsappAllowedChatIds.length} chat(s).`
            : 'Configure WHATSAPP_ALLOWED_CHAT_IDS before promising operational broadcast in the mesh.',
          runtimeStatus?.providerDecision
            ? runtimeStatus.providerDecision
            : 'Explicit provider choice avoids locking rollout into a single technical path.',
          runtimeStatus?.sessionDirConfigured ? `Session dir configured at ${config.whatsappSessionDir || 'modo default'}.`
            : provider === 'baileys'
              ? 'WHATSAPP_SESSION_DIR has not been set; the Baileys provider cannot start a persistent session yet.'
              : 'WHATSAPP_SESSION_DIR has not been set; the supervised local runtime continues using a controlled local queue.',
          runtimeStatus?.lastError ? `Latest WhatsApp runtime error: ${runtimeStatus.lastError}`
            : runtimeStatus?.mode === 'cloud-api'
              ? 'WhatsApp runtime uses Meta Cloud API for real webhook, replies, and broadcast.'
              : 'WhatsApp runtime records controlled deliveries in the supervised local queue before a real provider is connected.',
        ]
      : [
          'WhatsApp has a Zavorth runtime path, but remains disabled until provider and valid credentials are connected.',
          'Set WHATSAPP_PROVIDER and the selected provider credentials to activate webhook, outbound, and official doctor.',
        ],
  };
}
