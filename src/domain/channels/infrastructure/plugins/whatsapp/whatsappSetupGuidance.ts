/**
 * WhatsApp setup guidance declaration.
 *
 * WhatsApp owns its setup copy: env vars written by the setup guide
 * (Cloud API, Baileys, and local variants), apply summary, next steps,
 * the operator prepare checklist (including the Cloud API notes
 * heuristic), and the action hint. Central services consult this
 * declaration through the setup guidance registry and never name the
 * channel.
 */

import path from 'path';
import { config } from '../../../../../shared/config/index.js';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const whatsappSetupGuidance: ChannelSetupGuidance = {
  channelId: 'whatsapp',
  modes: ['cloud-api', 'baileys', 'local'],
  envVars: [
    {
      key: 'WHATSAPP_ENABLED',
      value: 'true',
    },
    {
      key: 'WHATSAPP_PROVIDER',
      valuePerMode: {
        'cloud-api': 'cloud-api',
        baileys: 'baileys',
        local: 'local',
      },
    },
    {
      key: 'WHATSAPP_ALLOWED_CHAT_IDS',
      inputField: 'allowedChatIds',
      envFallback: 'WHATSAPP_ALLOWED_CHAT_IDS',
    },
    {
      key: 'WHATSAPP_PHONE_NUMBER_ID',
      inputField: 'phoneNumberId',
      envFallback: 'WHATSAPP_PHONE_NUMBER_ID',
      inputModes: ['cloud-api'],
    },
    {
      key: 'WHATSAPP_ACCESS_TOKEN',
      inputField: 'accessToken',
      envFallback: 'WHATSAPP_ACCESS_TOKEN',
      inputModes: ['cloud-api'],
    },
    {
      key: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      inputField: 'webhookVerifyToken',
      envFallback: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
      inputModes: ['cloud-api'],
    },
    {
      key: 'WHATSAPP_SESSION_DIR',
      inputField: 'sessionDir',
      envFallback: 'WHATSAPP_SESSION_DIR',
      inputModes: ['baileys'],
      fallbackPerMode: {
        baileys: (projectRoot: string) => path.resolve(projectRoot, 'data', 'whatsapp-session'),
        '*': '',
      },
    },
    {
      key: 'WHATSAPP_CLOUD_API_VERSION',
      inputField: 'cloudApiVersion',
      envFallback: 'WHATSAPP_CLOUD_API_VERSION',
      fallback: 'v20.0',
    },
  ],
  applySummary: {
    'cloud-api': 'WhatsApp Cloud API is ready for final configuration in the .env file.',
    baileys: 'WhatsApp Baileys is ready for local bootstrap with persistent session directory.',
    '*': 'WhatsApp local local has been prepared for controlled runtime rollout.',
  },
  nextSteps: {
    'cloud-api': [
      'Fill in WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, and WHATSAPP_WEBHOOK_VERIFY_TOKEN if they are still empty.',
      'Register /api/webhooks/whatsapp as the Cloud API callback and validate hub.challenge.',
      'Run npm run test:channels:smoke and then /channels broadcast-test whatsapp.',
    ],
    baileys: [
      'Validate the local session directory before starting the Baileys provider.',
      'Set WHATSAPP_ALLOWED_CHAT_IDS for controlled rollout chats.',
      'Run npm run test:channels:smoke to validate Baileys mode in this runtime.',
    ],
    '*': [
      'Set WHATSAPP_ALLOWED_CHAT_IDS for the chats that will receive tests.',
      'Start the supervised runtime to materialize local outbox and status.',
      'Run npm run test:channels:smoke to validate the local mode of this runtime.',
    ],
  },
  prepareChecklist: {
    webhook: [
      'Confirm WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, and WHATSAPP_WEBHOOK_VERIFY_TOKEN.',
      'Register /api/webhooks/whatsapp as the Cloud API callback and validate the hub.challenge.',
      'Keep WHATSAPP_ALLOWED_CHAT_IDS aligned with chats that will receive mesh rollout.',
      'Use /channels broadcast-test whatsapp to validate real outbound delivery after the webhook is ready.',
    ],
    '*': [
      'Confirm WHATSAPP_ALLOWED_CHAT_IDS for chats that will receive tests.',
      'Validate the supervised local runtime with /channels broadcast-test whatsapp before expanding rollout.',
      'Keep the adapter in controlled local mode until promoting an official provider or dedicated bridge.',
    ],
  },
  resolvePrepareChecklistKey: ({ transport, notes }: { transport: string; notes: string[] }) =>
    (transport === 'webhook'
      || notes.some((note: string) => /cloud api|meta cloud api/i.test(String(note || ''))))
      ? 'webhook'
      : transport,
  actionHint: {
    webhook: {
      ready: 'Use /channels broadcast-test whatsapp and confirm the callback at /api/webhooks/whatsapp.',
      fallback: 'Complete verify token, allowed chats, and the /api/webhooks/whatsapp callback before expanding rollout.',
    },
    '*': {
      ready: 'Use /channels broadcast-test whatsapp to validate the supervised local WhatsApp runtime.',
      fallback: 'Configure allowed chats and supervised local bootstrap before promising real WhatsApp operation.',
    },
  },
  channelProviderProbe: true,
  resolveProbeCheckedTarget: ({ mode, fallbackTarget }) => {
    if (mode === 'cloud-api') {
      return `https://graph.facebook.com/${String(config.whatsappCloudApiVersion || 'v20.0').trim()}/<phone-number-id>`;
    }
    if (mode === 'baileys') {
      return String(config.whatsappSessionDir || '').trim() || fallbackTarget;
    }
    return String(config.whatsappStatusFile || '').trim() || fallbackTarget;
  },
  isRuntimeReady: () => {
    if (!config.whatsappEnabled) {
      return false;
    }
    if (config.whatsappProvider === 'local') {
      return true;
    }
    if (config.whatsappProvider === 'baileys') {
      return Boolean(String(config.whatsappSessionDir || '').trim());
    }
    return Boolean(
      String(config.whatsappPhoneNumberId || '').trim()
      && String(config.whatsappAccessToken || '').trim()
      && String(config.whatsappWebhookVerifyToken || '').trim(),
    );
  },
};
