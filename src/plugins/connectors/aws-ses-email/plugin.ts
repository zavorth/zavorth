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
  summary: 'Sends emails via Amazon Simple Email Service',
  description: 'Sends emails via Amazon Simple Email Service with support for templates, batches, and email verification.',
  
  capabilities: [
    { id: 'send_email', description: 'Send transactional emails via AWS SES' },
    { id: 'send_template', description: 'Send templated emails' },
    { id: 'send_batch', description: 'Send batch emails' },
    { id: 'verify_email', description: 'Verify email addresses' },
  ],
  
  permissions: 'auto',
  
  tags: ['email', 'aws', 'ses', 'amazon'],
});