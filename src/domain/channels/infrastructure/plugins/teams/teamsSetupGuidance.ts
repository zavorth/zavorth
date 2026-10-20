/**
 * Microsoft Teams setup guidance declaration.
 *
 * Teams owns its setup copy: env vars written by the setup guide, apply
 * summary, next steps, the operator prepare checklist, and the action
 * hint. Central services consult this declaration through the setup
 * guidance registry and never name the channel.
 */

import path from 'path';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const teamsSetupGuidance: ChannelSetupGuidance = {
  channelId: 'teams',
  modes: ['graph-bot'],
  envVars: [
    {
      key: 'TEAMS_ENABLED',
      value: 'true',
    },
    {
      key: 'TEAMS_TRANSPORT',
      value: 'graph-bot',
    },
    {
      key: 'TEAMS_APP_ID',
      inputField: 'appId',
      envFallback: 'TEAMS_APP_ID',
    },
    {
      key: 'TEAMS_APP_PASSWORD',
      inputField: 'appPassword',
      envFallback: 'TEAMS_APP_PASSWORD',
    },
    {
      key: 'TEAMS_CLIENT_SECRET',
      inputField: 'clientSecret',
      envFallback: 'TEAMS_CLIENT_SECRET',
    },
    {
      key: 'TEAMS_TENANT_ID',
      inputField: 'tenantId',
      envFallback: 'TEAMS_TENANT_ID',
    },
    {
      key: 'TEAMS_ALLOWED_CONVERSATION_IDS',
      inputField: 'allowedConversationIds',
      envFallback: 'TEAMS_ALLOWED_CONVERSATION_IDS',
    },
    {
      key: 'TEAMS_STATUS_FILE',
      inputField: 'statusFile',
      envFallback: 'TEAMS_STATUS_FILE',
      fallback: (projectRoot: string) => path.resolve(projectRoot, 'data', 'runtime', 'teams-status.json'),
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_TEAMS_OPEN',
      value: 'false',
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_TEAMS_ALLOWED',
      inputField: 'allowedConversationIds',
      envFallback: 'ZAVORTH_CHANNEL_POLICY_TEAMS_ALLOWED',
    },
  ],
  applySummary: {
    '*': 'Teams Graph/Bot Framework has been prepared for final configuration.',
  },
  nextSteps: {
    '*': [
      'Create the app/bot in Azure and fill in tenant, app id, and secret.',
      'Configure TEAMS_ALLOWED_CONVERSATION_IDS before publishing rollout.',
      'Run npm run test:channels:smoke to validate the local setup.',
    ],
  },
  prepareChecklist: {
    '*': [
      'Configure tenant, app id, and Teams secret before publishing the webhook.',
      'Use allowlist by conversation id before exposing the bot to a real tenant.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Prepare TEAMS_APP_ID, TEAMS_TENANT_ID, secret and allowed conversations before publishing o webhook /api/webhooks/teams.',
    },
  },
};
