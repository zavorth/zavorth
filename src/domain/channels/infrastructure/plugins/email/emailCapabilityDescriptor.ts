/**
 * Email capability descriptor declaration.
 *
 * Email owns its platform capability description: readiness, transport,
 * env keys, and operator notes. The platform capability service consults
 * this declaration by channel id and never names the channel.
 */

import type {
  CapabilityDescriptor,
  PlatformCapabilityRuntime,
} from '../../../../../domain/ecosystem/platform-capability/PlatformCapabilityTypes.js';

export function describeEmailCapability(runtime: PlatformCapabilityRuntime): CapabilityDescriptor {
  const status = runtime.readPlannedChannelRuntimeStatus(runtime.envValue('EMAIL_STATUS_FILE'));
  const enabled = runtime.envBoolean('EMAIL_ENABLED') || Boolean(status?.enabled);
  const allowedRecipients = runtime.envList('EMAIL_ALLOWED_RECIPIENTS');
  const smtpConfigured = Boolean(runtime.envValue('EMAIL_SMTP_HOST') || runtime.envValue('SMTP_HOST'));
  const imapConfigured = Boolean(runtime.envValue('EMAIL_IMAP_HOST') || runtime.envValue('IMAP_HOST'));
  const localOutboxReady = enabled && allowedRecipients.length > 0;
  const configured = enabled || smtpConfigured || imapConfigured || allowedRecipients.length > 0;
  const ready = Boolean(
    localOutboxReady
    && allowedRecipients.length > 0
    && status?.started !== false
    && !status?.lastError,
  );

  return {
    platform: 'email',
    implementationState: configured ? 'partial' : 'planned',
    readiness: ready ? 'ready' : configured ? 'partial' : 'planned',
    configured,
    transport: smtpConfigured ? 'native' : configured ? 'local' : 'planned',
    envKeys: [
      'EMAIL_ENABLED',
      'EMAIL_SMTP_HOST',
      'EMAIL_SMTP_PORT',
      'EMAIL_SMTP_USER',
      'EMAIL_SMTP_PASS',
      'EMAIL_IMAP_HOST',
      'EMAIL_ALLOWED_RECIPIENTS',
      'EMAIL_OUTBOX_DIR',
      'EMAIL_STATUS_FILE',
    ],
    notes: configured
      ? [
          'Email works as a universal fallback for notifications and approvals when real chat is not ready.',
          smtpConfigured ? 'SMTP has host configured for outbound.'
            : 'SMTP is not configured yet; the channel can operate in supervised local-outbox mode.',
          imapConfigured ? 'IMAP has host configured for inbound/approval polling.'
            : 'IMAP is optional in the first rollout; inbound by reply can be added later.',
          allowedRecipients.length > 0
            ? `Active recipient rollout for ${allowedRecipients.length} email(s).`
            : 'Configure EMAIL_ALLOWED_RECIPIENTS before allowing send.',
          status?.lastError ? `Latest Email runtime error: ${status.lastError}`
            : 'Use local doctor before enabling approvals by email.',
        ]
      : [
          'Email is mapped as a planned fallback for notification and approval.',
          'Configure recipient allowlist; SMTP remains optional to move from local-outbox to real outbound.',
        ],
  };
}
