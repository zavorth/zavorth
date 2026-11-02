/**
 * Open Banking Payment Connector Plugin
 * 
 * Handles Open Banking Payment Initiation (PISP) with cryptographic consent tokens.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'openbanking-payment',
  label: 'Open Banking Payment (PISP)',
  version: '1.0.0',
  kind: 'connector',
  summary: 'Processes Open Banking Payment Initiation with cryptographic consent tokens',
  description: 'Connects to Open Banking Payment Initiation Services (PISP) with cryptographic consent tokens, supporting multiple banks and secure payment flows.',
  
  capabilities: [
    { id: 'payment', description: 'Process Open Banking payments via PISP' },
    { id: 'consent', description: 'Manage payment consent flows' },
    { id: 'webhook', description: 'Supports Open Banking webhooks' },
  ],
  
  permissions: 'auto',
  
  tags: ['payment', 'openbanking', 'pisp', 'brazil', 'consent'],
});