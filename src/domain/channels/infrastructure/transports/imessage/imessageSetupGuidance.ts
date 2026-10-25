/**
 * iMessage setup guidance declaration.
 *
 * iMessage owns its setup copy: env vars written by the setup guide,
 * apply summary, next steps, the operator prepare checklist, and the
 * action hint. Central services consult this declaration through the
 * setup guidance registry and never name the channel.
 */

import path from 'path';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const imessageSetupGuidance: ChannelSetupGuidance = {
  channelId: 'imessage',
  modes: ['mac-bridge'],
  envVars: [
    {
      key: 'IMESSAGE_ENABLED',
      value: 'true',
    },
    {
      key: 'IMESSAGE_BRIDGE_MODE',
      value: 'mac-bridge',
    },
    {
      key: 'IMESSAGE_NODE_ID',
      inputField: 'nodeId',
      envFallback: 'IMESSAGE_NODE_ID',
    },
    {
      key: 'IMESSAGE_BRIDGE_SCRIPT',
      inputField: 'bridgeScript',
      envFallback: 'IMESSAGE_BRIDGE_SCRIPT',
    },
    {
      key: 'IMESSAGE_ALLOWED_RECIPIENTS',
      inputField: 'allowedRecipients',
      envFallback: 'IMESSAGE_ALLOWED_RECIPIENTS',
    },
    {
      key: 'IMESSAGE_READ_ONLY',
      inputField: 'readOnly',
      envFallback: 'IMESSAGE_READ_ONLY',
      fallback: 'true',
    },
    {
      key: 'IMESSAGE_OUTBOX_DIR',
      inputField: 'outboxDir',
      envFallback: 'IMESSAGE_OUTBOX_DIR',
      fallback: (projectRoot) => path.resolve(projectRoot, 'data', 'imessage-bridge', 'outbox'),
    },
    {
      key: 'IMESSAGE_STATUS_FILE',
      inputField: 'statusFile',
      envFallback: 'IMESSAGE_STATUS_FILE',
      fallback: (projectRoot) => path.resolve(projectRoot, 'data', 'runtime', 'imessage-bridge-status.json'),
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_IMESSAGE_OPEN',
      value: 'false',
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_IMESSAGE_ALLOWED',
      inputField: 'allowedRecipients',
      envFallback: 'ZAVORTH_CHANNEL_POLICY_IMESSAGE_ALLOWED',
    },
  ],
  applySummary: {
    '*': 'iMessage Mac bridge has been prepared in experimental/read-only mode.',
  },
  nextSteps: {
    '*': [
      'Start a macOS Node Host and fill in IMESSAGE_NODE_ID.',
      'Keep IMESSAGE_READ_ONLY=true until inbound and policy are validated.',
      'Run npm run test:channels:smoke before enabling sending.',
    ],
  },
  prepareChecklist: {
    '*': [
      'Start a macOS Node Host and confirm the Mac bridge snapshot.',
      'Start with IMESSAGE_READ_ONLY=true and require approval/trust before sending.',
      'Use a recipient allowlist to prevent invisible automation in personal conversations.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Start a macOS Node Host, keep it read-only, and validate IMESSAGE_ALLOWED_RECIPIENTS before allowing send.',
    },
  },
};
