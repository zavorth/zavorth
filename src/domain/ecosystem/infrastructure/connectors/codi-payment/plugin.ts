/**
 * CoDi Payment Connector Plugin
 * 
 * Handles Mexican CoDi (Cobro Digital) via Banxico.
 */

export default {
  id: 'codi-payment',
  label: 'CoDi Digital Collection (Banxico)',
  version: '1.0.0',
  kind: 'connector',
  summary: 'Processes CoDi digital collections via Banxico with QR codes',
  description: 'Mexican CoDi (Cobro Digital) via Banco de México with QR codes, instant settlement, and interoperability with SPEI.',
  
  capabilities: [
    { id: 'payment', description: 'Process CoDi payments via Banxico' },
    { id: 'collect', description: 'Create CoDi collection requests with QR codes' },
    { id: 'refund', description: 'Process CoDi refunds' },
    { id: 'inquiry', description: 'Query transaction status' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      institutionId: { 
        type: 'string', 
        format: 'secret', 
        description: 'Institution ID from Banxico' 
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
      clabe: { 
        type: 'string', 
        description: 'CLABE account number (18 digits)' 
      },
      baseUrl: { 
        type: 'string', 
        default: 'https://api.banxico.org.mx/codi',
        description: 'Banxico CoDi API base URL' 
      },
    },
    required: ['institutionId', 'certificate', 'privateKey', 'clabe'],
  },
  
  entrypoint: { 
    module: './codi-client', 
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
  
  tags: ['payment', 'codi', 'banxico', 'mexico', 'qr_code', 'spei'],
};