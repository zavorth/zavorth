/**
 * Open Banking Payment Connector Plugin
 * 
 * Handles Open Banking Payment Initiation (PISP) with cryptographic consent tokens.
 */

export default {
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
  
  configSchema: {
    type: 'object',
    properties: {
      clientId: { 
        type: 'string', 
        format: 'secret', 
        description: 'Open Banking Client ID' 
      },
      clientSecret: { 
        type: 'string', 
        format: 'secret', 
        description: 'Open Banking Client Secret' 
      },
      certificate: { 
        type: 'string', 
        format: 'secret', 
        description: 'TLS Certificate for mTLS' 
      },
      privateKey: { 
        type: 'string', 
        format: 'secret', 
        description: 'Private Key for mTLS' 
      },
      keyId: { 
        type: 'string', 
        description: 'Key ID for signing requests' 
      },
      baseUrl: { 
        type: 'string', 
        default: 'https://api.openbankingbrasil.org.br',
        description: 'Open Banking API base URL' 
      },
    },
    required: ['clientId', 'clientSecret'],
  },
  
  entrypoint: { 
    module: './openbanking-client', 
    exportName: 'register', 
    runtime: 'node' 
  },
  
  lifecycle: {
    actions: ['install', 'enable', 'disable', 'uninstall', 'invoke', 'doctor', 'upgrade'],
    defaultAction: 'invoke',
  },
  
  policy: {
    defaultTrust: 'review',
    requiresApproval: true,
    allowNetworkByDefault: true,
    sandboxProfile: 'networked',
  },
  
  tags: ['payment', 'openbanking', 'pisp', 'brazil', 'consent'],
};