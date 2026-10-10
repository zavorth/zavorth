/**
 * Email setup guidance declaration.
 *
 * Email owns its setup copy: env vars written by the setup guide
 * (SMTP/IMAP and local-outbox variants), apply summary, next steps, the
 * operator prepare checklist, and the action hint. Central services
 * consult this declaration through the setup guidance registry and
 * never name the channel.
 */

import path from 'path';
import type { ChannelSetupGuidance } from '../../../application/setup-guidance/ChannelSetupGuidanceContract.js';

export const emailSetupGuidance: ChannelSetupGuidance = {
  channelId: 'email',
  modes: ['smtp-imap', 'local-outbox'],
  envVars: [
    {
      key: 'EMAIL_ENABLED',
      value: 'true',
    },
    {
      key: 'EMAIL_TRANSPORT',
      valuePerMode: {
        'smtp-imap': 'smtp-imap',
        '*': 'local-outbox',
      },
    },
    {
      key: 'EMAIL_SMTP_HOST',
      inputField: 'smtpHost',
      envFallback: 'EMAIL_SMTP_HOST',
      extraEnvFallbacks: ['SMTP_HOST'],
    },
    {
      key: 'EMAIL_SMTP_PORT',
      inputField: 'smtpPort',
      envFallback: 'EMAIL_SMTP_PORT',
      fallback: '587',
    },
    {
      key: 'EMAIL_SMTP_USER',
      inputField: 'smtpUser',
      envFallback: 'EMAIL_SMTP_USER',
    },
    {
      key: 'EMAIL_SMTP_PASS',
      inputField: 'smtpPass',
      envFallback: 'EMAIL_SMTP_PASS',
    },
    {
      key: 'EMAIL_IMAP_HOST',
      inputField: 'imapHost',
      envFallback: 'EMAIL_IMAP_HOST',
      extraEnvFallbacks: ['IMAP_HOST'],
    },
    {
      key: 'EMAIL_ALLOWED_RECIPIENTS',
      inputField: 'allowedRecipients',
      envFallback: 'EMAIL_ALLOWED_RECIPIENTS',
    },
    {
      key: 'EMAIL_OUTBOX_DIR',
      inputField: 'outboxDir',
      envFallback: 'EMAIL_OUTBOX_DIR',
      fallback: (projectRoot) => path.resolve(projectRoot, 'data', 'email-bridge', 'outbox'),
    },
    {
      key: 'EMAIL_STATUS_FILE',
      inputField: 'statusFile',
      envFallback: 'EMAIL_STATUS_FILE',
      fallback: (projectRoot) => path.resolve(projectRoot, 'data', 'runtime', 'email-status.json'),
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_EMAIL_OPEN',
      value: 'false',
    },
    {
      key: 'ZAVORTH_CHANNEL_POLICY_EMAIL_ALLOWED',
      inputField: 'allowedRecipients',
      envFallback: 'ZAVORTH_CHANNEL_POLICY_EMAIL_ALLOWED',
    },
  ],
  applySummary: {
    'smtp-imap': 'Email SMTP/IMAP has been prepared as an operational fallback.',
    '*': 'Email local-outbox has been prepared as an operational fallback.',
  },
  nextSteps: {
    '*': [
      'Configure EMAIL_ALLOWED_RECIPIENTS to enable the local-outbox fallback.',
      'Add SMTP when you want real outbound notifications.',
      'Add IMAP when you want email response approvals.',
      'Run npm run test:channels:smoke to validate the local setup.',
    ],
  },
  prepareChecklist: {
    '*': [
      'Configure SMTP and recipient allowlist for outbound notifications.',
      'Add IMAP only when approvals by email reply are needed.',
    ],
  },
  actionHint: {
    '*': {
      ready: 'Configure EMAIL_ALLOWED_RECIPIENTS for supervised local outbox; SMTP/IMAP can be added later for outbound delivery and approvals by reply.',
    },
  },
};
