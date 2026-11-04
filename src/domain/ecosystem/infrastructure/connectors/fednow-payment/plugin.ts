/**
 * FedNow Payment Connector Plugin
 * 
 * Handles US FedNow instant payments via Federal Reserve.
 */

export default {
  id: 'fednow-payment',
  label: 'FedNow Instant Payment (Federal Reserve)',
  version: '1.0.0',
  kind: 'connector',
  summary: 'Processes FedNow instant payments via Federal Reserve with ISO 20022',
  description: 'US Federal Reserve FedNow Service for instant payments with ISO 20022 messaging, 24/7/365 availability, and real-time settlement.',
  
  capabilities: [
    { id: 'payment', description: 'Process FedNow payments via Federal Reserve' },
    { id: 'refund', description: 'Process FedNow refunds' },
    { id: 'inquiry', description: 'Query transaction status' },
    { id: 'liquidity', description: 'Manage liquidity and account balances' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      participantId: { 
        type: 'string', 
        format: 'secret', 
        description: 'FedNow participant ID' 
      },
      certificate: { 
        type: 'string', 
        format: 'secret', 
        description: 'X.509 certificate for mTLS' 
      },
      privateKey: { 
        type: 'string', 
        format: 'secret', 
        description: 'Private key for signing' 
      },
      routingNumber: { 
        type: 'string', 
        description: 'ABA routing number' 
      },
      baseUrl: { 
        type: 'string', 
        default: 'https://fednow.frbservices.org',
        description: 'FedNow API base URL' 
      },
    },
    required: ['participantId', 'certificate', 'privateKey', 'routingNumber'],
  },
  
  entrypoint: { 
    module: './fednow-client', 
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
  
  tags: ['payment', 'fednow', 'federal_reserve', 'usa', 'instant', 'iso20022'],
};