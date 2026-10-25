/**
 * Signal setup guidance declaration.
 *
 * Signal owns its setup copy: env vars written by the setup guide, apply
 * summary, next steps, the operator prepare checklist, and the action
 * hint. Central services consult this declaration through the setup
 * guidance registry and never name the channel.
 */

import path from 'path';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const signalSetupGuidance: ChannelSetupGuidance = {
  channelId: 'signal',
  modes: ['signal-cli'],
  envVars: [
    {
      key: 'SIGNAL_ENABLED',
      value: 'true',
    },
    {
      key: 'SIGNAL_TRANSPORT',
      value: 'signal-cli',
    },
    {
      key: 'SIGNAL_CLI_PATH',
      inputField: 'cliPath',
      envFallback: 'SIGNAL_CLI_PATH',
      fallback: 'signal-cli',
    },
    {
      key: 'SIGNAL_JSONRPC_URL',
      inputField: 'jsonRpcUrl',
      envFallback: 'SIGNAL_JSONRPC_URL',
    },
    {
      key: 'SIGNAL_ACCOUNT_NUMBER',
      inputField: 'accountNumber',
      envFallback: 'SIGNAL_ACCOUNT_NUMBER',
    },
    {
      key: 'SIGNAL_ALLOWED_RECIPIENTS',
      inputField: 'allowedRecipients',
      envFallback: 'SIGNAL_ALLOWED_RECIPIENTS',
    },
    {
      key: 'SIGNAL_OUTBOX_DIR',
      inputField: 'outboxDir',
      envFallback: 'SIGNAL_OUTBOX_DIR',
      fallback: (projectRoot: string) => path.resolve(projectRoot, 'data', 'signal-bridge', 'outbox'),
    },
    {
      key: 'SIGNAL_STATUS_FILE',
      inputField: 'statusFile',
      envFallback: 'SIGNAL_STATUS_FILE',
      fallback: (projectRoot: string) => path.resolve(projectRoot, 'data', 'runtime', 'signal-bridge-status.json'),
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_SIGNAL_OPEN',
      value: 'false',
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_SIGNAL_ALLOWED',
      inputField: 'allowedRecipients',
      envFallback: 'ZAVORTH_CHANNEL_POLICY_SIGNAL_ALLOWED',
    },
  ],
  applySummary: {
    '*': 'Signal bridge has been prepared for final signal-cli configuration.',
  },
  nextSteps: {
    '*': [
      'Install/register signal-cli with a dedicated account.',
      'Fill in SIGNAL_ACCOUNT_NUMBER and SIGNAL_ALLOWED_RECIPIENTS.',
      'Run npm run test:channels:smoke to validate the local bridge.',
    ],
  },
  prepareChecklist: {
    '*': [
      'Confirm signal-cli/JSON-RPC and a dedicated account before activating inbound/outbound.',
      'Keep ZAVORTH_CHANNEL_POLICY_SIGNAL_OPEN=false and use a recipient allowlist.',
      'Validate the local doctor and supervised outbox before real sending.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Prepare signal-cli/JSON-RPC, SIGNAL_ACCOUNT_NUMBER e SIGNAL_ALLOWED_RECIPIENTS; after run /channels doctor signal.',
    },
  },
};
