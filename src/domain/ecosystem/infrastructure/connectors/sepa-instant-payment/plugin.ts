/**
 * SEPA Instant Payment Connector Plugin
 * 
 * Handles SEPA Instant Credit Transfer (SCT Inst) via EBA/EU.
 */

export default {
  id: 'sepa-instant-payment',
  label: 'SEPA Instant Credit Transfer (EBA)',
  version: '1.0.0',
  kind: 'connector',
  summary: 'Processes SEPA Instant Credit Transfers via EBA with ISO 20022',
  description: 'SEPA Instant Credit Transfer (SCT Inst) via European Banking Authority with ISO 20022 messaging, 24/7/365 availability, and real-time settlement across Eurozone.',
  
  capabilities: [
    { id: 'payment', description: 'Process SEPA Instant payments via EBA' },
    { id: 'refund', description: 'Process SEPA Instant refunds' },
    { id: 'inquiry', description: 'Query transaction status' },
    { id: 'verification', description: 'Verify IBAN and BIC' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      bic: { 
        type: 'string', 
        format: 'secret', 
        description: 'Bank Identifier Code (BIC/SWIFT)' 
      },
      iban: { 
        type: 'string', 
        format: 'secret', 
        description: 'International Bank Account Number (IBAN)' 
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
      baseUrl: { 
        type: 'string', 
        default: 'https://api.eba.europa.eu/sepa-instant',
        description: 'EBA SEPA Instant API base URL' 
      },
    },
    required: ['bic', 'iban', 'certificate', 'privateKey'],
  },
  
  entrypoint: { 
    module: './sepa-instant-client', 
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
  
  tags: ['payment', 'sepa', 'eba', 'eu', 'instant', 'iso20022', 'sct_inst'],
};