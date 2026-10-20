/**
 * Instagram setup guidance declaration.
 *
 * Instagram owns its setup copy: env vars written by the setup guide
 * (Meta Messaging API and local outbox variants), apply summary, next
 * steps, the operator prepare checklist (including the Meta notes
 * heuristic), and the action hint. Central services consult this
 * declaration through the setup guidance registry and never name the
 * channel.
 */

import path from 'path';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const instagramSetupGuidance: ChannelSetupGuidance = {
  channelId: 'instagram',
  modes: ['meta-messaging', 'local'],
  envVars: [
    {
      key: 'INSTAGRAM_ENABLED',
      value: 'true',
    },
    {
      key: 'INSTAGRAM_PROVIDER',
      valuePerMode: {
        'meta-messaging': 'meta-messaging',
        '*': 'local',
      },
    },
    {
      key: 'INSTAGRAM_GRAPH_API_VERSION',
      inputField: 'graphApiVersion',
      envFallback: 'INSTAGRAM_GRAPH_API_VERSION',
      fallback: 'v20.0',
    },
    {
      key: 'INSTAGRAM_BUSINESS_ACCOUNT_ID',
      inputField: 'businessAccountId',
      envFallback: 'INSTAGRAM_BUSINESS_ACCOUNT_ID',
      inputModes: ['meta-messaging'],
    },
    {
      key: 'INSTAGRAM_ACCESS_TOKEN',
      inputField: 'accessToken',
      envFallback: 'INSTAGRAM_ACCESS_TOKEN',
      inputModes: ['meta-messaging'],
    },
    {
      key: 'INSTAGRAM_WEBHOOK_VERIFY_TOKEN',
      inputField: 'webhookVerifyToken',
      envFallback: 'INSTAGRAM_WEBHOOK_VERIFY_TOKEN',
      inputModes: ['meta-messaging'],
    },
    {
      key: 'INSTAGRAM_ALLOWED_RECIPIENT_IDS',
      inputField: 'allowedRecipientIds',
      envFallback: 'INSTAGRAM_ALLOWED_RECIPIENT_IDS',
    },
    {
      key: 'INSTAGRAM_OUTBOX_DIR',
      inputField: 'outboxDir',
      envFallback: 'INSTAGRAM_OUTBOX_DIR',
      fallback: (projectRoot: string) => path.resolve(projectRoot, 'data', 'instagram-bridge', 'outbox'),
    },
    {
      key: 'INSTAGRAM_STATUS_FILE',
      inputField: 'statusFile',
      envFallback: 'INSTAGRAM_STATUS_FILE',
      fallback: (projectRoot: string) => path.resolve(projectRoot, 'data', 'runtime', 'instagram-status.json'),
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_INSTAGRAM_OPEN',
      value: 'false',
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_INSTAGRAM_ALLOWED',
      inputField: 'allowedRecipientIds',
      envFallback: 'ZAVORTH_CHANNEL_POLICY_INSTAGRAM_ALLOWED',
    },
  ],
  applySummary: {
    'meta-messaging': 'Instagram Messaging API is ready for final configuration in the .env file.',
    '*': 'Instagram local local has been prepared for controlled runtime rollout.',
  },
  nextSteps: {
    'meta-messaging': [
      'Fill in INSTAGRAM_BUSINESS_ACCOUNT_ID, INSTAGRAM_ACCESS_TOKEN, and INSTAGRAM_WEBHOOK_VERIFY_TOKEN if they are still empty.',
      'Register /api/webhooks/instagram as the Instagram Messaging API callback and validate hub.challenge.',
      'Run npm run test:channels:smoke and then /channels broadcast-test instagram.',
    ],
    '*': [
      'Set INSTAGRAM_ALLOWED_RECIPIENT_IDS for the recipients that will receive tests.',
      'Start the supervised runtime to materialize local outbox and status.',
      'Promote to meta-messaging when the official Meta credentials are ready.',
    ],
  },
  prepareChecklist: {
    webhook: [
      'Confirm INSTAGRAM_BUSINESS_ACCOUNT_ID, INSTAGRAM_ACCESS_TOKEN, and INSTAGRAM_WEBHOOK_VERIFY_TOKEN.',
      'Register /api/webhooks/instagram as a callback of the Meta Instagram Messaging API and validate the hub.challenge.',
      'Keep INSTAGRAM_ALLOWED_RECIPIENT_IDS aligned with approved recipients before rollout.',
      'Use /channels broadcast-test instagram to validate real outbound delivery after the webhook is ready.',
    ],
    '*': [
      'Confirm INSTAGRAM_ALLOWED_RECIPIENT_IDS for recipients that will receive tests.',
      'Set INSTAGRAM_PROVIDER=meta-messaging to activate real Meta DM.',
      'Validate the supervised local outbox with /channels broadcast-test instagram before connecting official credentials.',
    ],
  },
  resolvePrepareChecklistKey: ({ transport, notes }: { transport: string; notes: string[] }) =>
    (transport === 'webhook'
      || notes.some((note: string) => /instagram messaging|meta graph|meta instagram/i.test(String(note || ''))))
      ? 'webhook'
      : transport,
  actionHint: {
    webhook: {
      ready: 'Use /channels broadcast-test instagram and confirm the callback at /api/webhooks/instagram.',
      fallback: 'Complete business account, verify token, allowed recipients, and the /api/webhooks/instagram callback before rollout.',
    },
    '*': {
      ready: 'Use /channels broadcast-test instagram to validate the supervised local Instagram outbox.',
      fallback: 'Prepare the Meta Instagram Messaging API or allowed recipients before promising real DM delivery.',
    },
  },
};
