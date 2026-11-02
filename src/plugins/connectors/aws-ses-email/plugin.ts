/**
 * AWS SES Email Connector Plugin
 * 
 * Handles email sending via AWS SES.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'aws-ses-email',
  label: 'AWS SES Email Sender',
  version: '1.0.0',
  kind: 'connector',
  moduleKind: 'email',
  summary: 'Sends emails via Amazon Simple Email Service',
  description: 'Sends emails via Amazon Simple Email Service with support for templates, batches, and email verification.',
  
  capabilities: [
    { id: 'send_email', description: 'Send transactional emails via AWS SES' },
    { id: 'send_template', description: 'Send templated emails' },
    { id: 'send_batch', description: 'Send batch emails' },
    { id: 'verify_email', description: 'Verify email addresses' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      region: { 
        type: 'string', 
        default: 'us-east-1',
        description: 'AWS Region' 
      },
      accessKeyId: { 
        type: 'string', 
        format: 'secret', 
        description: 'AWS Access Key ID' 
      },
      secretAccessKey: { 
        type: 'string', 
        format: 'secret', 
        description: 'AWS Secret Access Key' 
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
    required: ['accessKeyId', 'secretAccessKey'],
  },
  
  entrypoint: { 
    module: './aws-ses-client', 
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
  
  tags: ['email', 'aws', 'ses', 'amazon'],
});