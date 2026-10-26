/**
 * Slack setup guidance declaration.
 *
 * Slack owns its setup copy: env vars written by the setup guide (native
 * Web API and local outbox variants), apply summary, next steps, the
 * operator prepare checklist (including the Web API notes heuristic), and
 * the action hint. Central services consult this declaration through the
 * setup guidance registry and never name the channel.
 */

import { config } from '../../../../../shared/config/index.js';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const slackSetupGuidance: ChannelSetupGuidance = {
  channelId: 'slack',
  modes: ['native', 'local'],
  envVars: [
    {
      key: 'SLACK_ENABLED',
      value: 'true',
    },
    {
      key: 'SLACK_TRANSPORT',
      valuePerMode: {
        native: 'native',
        '*': 'local',
      },
    },
    {
      key: 'SLACK_ALLOWED_CHANNEL_IDS',
      inputField: 'allowedChannelIds',
      envFallback: 'SLACK_ALLOWED_CHANNEL_IDS',
    },
    {
      key: 'SLACK_WORKSPACE_ID',
      inputField: 'workspaceId',
      envFallback: 'SLACK_WORKSPACE_ID',
    },
    {
      key: 'SLACK_BOT_TOKEN',
      inputField: 'botToken',
      envFallback: 'SLACK_BOT_TOKEN',
      inputModes: ['native'],
    },
    {
      key: 'SLACK_SIGNING_SECRET',
      inputField: 'signingSecret',
      envFallback: 'SLACK_SIGNING_SECRET',
      inputModes: ['native'],
    },
  ],
  applySummary: {
    native: 'Slack native is ready for final configuration in the .env file.',
    '*': 'Slack local local has been prepared for controlled runtime rollout.',
  },
  nextSteps: {
    native: [
      'Fill in SLACK_BOT_TOKEN and SLACK_SIGNING_SECRET if they are still empty.',
      'Point Slack to /api/webhooks/slack and validate the webhook signature.',
      'Run npm run test:channels:smoke and then /channels broadcast-test slack.',
    ],
    '*': [
      'Set SLACK_ALLOWED_CHANNEL_IDS for the channels that will receive tests.',
      'Start the supervised runtime to materialize local outbox and status.',
      'Run npm run test:channels:smoke to validate the local mode of this runtime.',
    ],
  },
  prepareChecklist: {
    native: [
      'Confirm SLACK_BOT_TOKEN and SLACK_SIGNING_SECRET before receiving real events.',
      'Point Slack to /api/webhooks/slack and validate the webhook signature.',
      'Review SLACK_ALLOWED_CHANNEL_IDS and the target workspace before opening mesh rollout.',
      'Use /channels broadcast-test slack to validate real outbound delivery after bootstrap.',
    ],
    '*': [
      'Set the initial Slack transport before opening sessions_send in the mesh.',
      'Map workspace/channel/thread policy and attachments before rollout.',
      'Promote the Slack adapter to supervised runtime only after credential bootstrap.',
    ],
  },
  resolvePrepareChecklistKey: ({ transport, notes }: { transport: string; notes: string[] }) =>
    (transport === 'native'
      || notes.some((note: string) => /slack web api|slack nactive|slack nativo/i.test(String(note || ''))))
      ? 'native'
      : transport,
  actionHint: {
    native: {
      ready: 'Use /channels broadcast-test slack and point Slack to /api/webhooks/slack.',
      fallback: 'Confirm bot token, allowed channels, and webhook /api/webhooks/slack before expanding rollout.',
    },
    '*': {
      ready: 'Use /channels broadcast-test slack to validate the supervised local Slack runtime.',
      fallback: 'Configure allowed channels and supervised local bootstrap before promising real Slack operation.',
    },
  },
  channelProviderProbe: true,
  resolveProbeCheckedTarget: ({ mode, fallbackTarget }) =>
    mode === 'native'
      ? `${String(config.slackApiBaseUrl || 'https://slack.com/api').trim().replace(/\/+$/, '')}/auth.test`
      : String(config.slackStatusFile || '').trim() || fallbackTarget,
  isRuntimeReady: () => {
    if (!config.slackEnabled) {
      return false;
    }
    if (config.slackTransport === 'local' || String(config.slackTransport) === 'stub') {
      return true;
    }
    return Boolean(
      config.slackTransport === 'native'
      && String(config.slackBotToken || '').trim()
      && String(config.slackSigningSecret || '').trim()
      && (config.slackAllowedChannelIds || []).length > 0,
    );
  },
};
