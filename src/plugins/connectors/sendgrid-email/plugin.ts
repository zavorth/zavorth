/**
 * SendGrid Email Connector Plugin
 * 
 * Handles email sending via SendGrid API.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'sendgrid-email',
  label: 'SendGrid Email Sender',
  version: '1.0.0',
  kind: 'connector',
  moduleKind: 'email',
  summary: 'Sends transactional and marketing emails via SendGrid',
  description: 'Sends transactional and marketing emails via SendGrid with support for templates, batches, tracking, and suppression management.',
  
  capabilities: [
    { id: 'send_email', description: 'Send transactional emails' },
    { id: 'send_template', description: 'Send templated emails' },
    { id: 'send_batch', description: 'Send batch emails' },
    { id: 'tracking', description: 'Open/click tracking' },
    { id: 'suppression', description: 'Suppression list management' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      apiKey: { 
        type: 'string', 
        format: 'secret', 
        description: 'SendGrid API Key' 
      },
      fromEmail: { 
        type: 'string', 
        default: 'noreply@zavorth.io',
        description: 'Default from email address' 
      },
      fromName: { 
        type: 'string', 
        default: 'Zavorth',
        description: 'Default from name' 
      },
    },
    required: ['apiKey'],
  },
  
  entrypoint: { 
    module: './sendgrid-client', 
    exportName: 'register', 
    runtime: 'node' 
  },
  
  lifecycle: {
    actions: ['install', 'enable', 'disable', 'uninstall', 'invoke', 'doctor', 'upgrade'],
    defaultAction: 'invoke',
  },
  
  policy: {
    defaultTrust: 'review',
    requiresApproval: false,
    allowNetworkByDefault: true,
    sandboxProfile: 'networked',
  },
  
  tags: ['email', 'sendgrid', 'template', 'batch'],
});