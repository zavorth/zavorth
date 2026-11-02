/**
 * PIX Payment Connector Plugin
 * 
 * Handles Brazilian instant payment (PIX) via BACEN/BaaS.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'pix-payment',
  label: 'PIX Instant Payment (BACEN)',
  version: '1.0.0',
  kind: 'connector',
  moduleKind: 'payment',
  summary: 'Processes PIX instant payments via BACEN/BaaS with dynamic EMV QR Code',
  description: 'Brazilian Central Bank PIX payment rails with dynamic EMV QR Code payload, txid tracking, single-roundtrip reconciliation, and zero vendor lock-in.',
  
  capabilities: [
    { id: 'payment', description: 'Process PIX payments via BACEN' },
    { id: 'refund', description: 'Process PIX refunds (MED)' },
    { id: 'webhook', description: 'Supports BACEN webhooks' },
    { id: 'emv_qrcode', description: 'Generates EMV QR Code payload' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      pixKey: { 
        type: 'string', 
        format: 'secret', 
        description: 'PIX Key (email, CPF, CNPJ, phone, or EVP)' 
      },
      merchant: { 
        type: 'string', 
        default: 'Zavorth Operator',
        description: 'Merchant name for QR Code' 
      },
    },
    required: ['pixKey'],
  },
  
  entrypoint: { 
    module: './pix-client', 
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
  
  tags: ['payment', 'pix', 'bacen', 'brasil', 'qr_code'],
});