/**
 * UPI Payment Connector Plugin
 * 
 * Handles Indian UPI (Unified Payments Interface) via NPCI.
 */

export default {
  id: 'upi-payment',
  label: 'UPI Instant Payment (NPCI)',
  version: '1.0.0',
  kind: 'connector',
  summary: 'Processes UPI instant payments via NPCI with QR code and VPA',
  description: 'Indian Unified Payments Interface (UPI) via NPCI with VPA, QR codes, intent-based payments, and collect requests.',
  
  capabilities: [
    { id: 'payment', description: 'Process UPI payments via NPCI' },
    { id: 'refund', description: 'Process UPI refunds' },
    { id: 'collect', description: 'Create collect requests (pull payments)' },
    { id: 'qr_code', description: 'Generate UPI QR codes' },
    { id: 'vpa_validation', description: 'Validate VPA addresses' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      merchantId: { 
        type: 'string', 
        format: 'secret', 
        description: 'Merchant ID from NPCI/UPI registry' 
      },
      merchantKey: { 
        type: 'string', 
        format: 'secret', 
        description: 'Merchant private key for signing' 
      },
      vpa: { 
        type: 'string', 
        format: 'secret', 
        description: 'Merchant VPA (e.g., merchant@bank)' 
      },
      baseUrl: { 
        type: 'string', 
        default: 'https://api.npci.org.in/upi',
        description: 'NPCI UPI API base URL' 
      },
    },
    required: ['merchantId', 'merchantKey', 'vpa'],
  },
  
  entrypoint: { 
    module: './upi-client', 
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
  
  tags: ['payment', 'upi', 'npci', 'india', 'qr_code', 'vpa'],
};