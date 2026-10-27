/**
 * Canonical self-registration for email (plugin-first, rm -rf safe).
 * Importing this module registers the email channel gateway module. Deleting this
 * folder removes the channel from the next scan with zero compile-time impact.
 */

import { config } from '../../../../../shared/config/index.js';
import { EmailGateway } from '../../../../../domain/channels/infrastructure/plugins/email/EmailGateway.js';
import { emailDescriptor } from '../../gateway/channelDescriptorCatalog.js';
import { getChannelPluginRegistry } from '../../gateway/ChannelPluginRegistry.js';
import { defineChannelPlugin } from '../../../application/plugins/defineChannelPlugin.js';
import { configBackedRepairPolicy } from '../../../application/plugins/channelRepairPolicy.js';
import { EMAIL_LABEL, EMAIL_SURFACE } from './surfaceDeclaration.js';

getChannelPluginRegistry().registerChannelPlugin(defineChannelPlugin({
  manifest: {
    "id": "email",
    "manifestVersion": 1,
    "label": EMAIL_LABEL,
    "capabilities": {
      "sendMessage": true,
      "editMessages": false,
      "reactToMessages": false,
      "interactiveApprovals": false,
      "mediaAttachments": true,
      "webhookIngress": false,
      "sessionManagement": true
    },
    "limits": {
      "maxMessageLength": 65535
    },
    "credentials": [
      {
        "name": "smtp host",
        "envRef": "SMTP_HOST",
        "required": false
      }
    ]
  },
  module: {
  descriptor: emailDescriptor,
  createGateway: (options) => new EmailGateway(options as never),
  createSurfaceGateway: (context) => new EmailGateway((context as { coreOrchestrator: unknown }).coreOrchestrator as never),
  isConfigured: () => Boolean(String(config.emailSmtpHost || '').trim() || String(config.emailImapHost || '').trim()),
  // The channel's doctor on call.
  repairPolicy: configBackedRepairPolicy({
    channelId: 'email',
    isConfigured: () => Boolean(String(config.emailSmtpHost || '').trim() || String(config.emailImapHost || '').trim()),
    readyHint: 'Email transport (SMTP/IMAP) is configured.',
    setupHint: 'Email is not configured.',
  }),
  },
  surface: EMAIL_SURFACE,
}));
