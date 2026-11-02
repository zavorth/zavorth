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
  summary: 'Processes PIX instant payments via BACEN/BaaS with dynamic EMV QR Code',
  description: 'Brazilian Central Bank PIX payment rails with dynamic EMV QR Code payload, txid tracking, single-roundtrip reconciliation, and zero vendor lock-in.',
  
  capabilities: [
    { id: 'payment', description: 'Process PIX payments via BACEN' },
    { id: 'refund', description: 'Process PIX refunds (MED)' },
    { id: 'webhook', description: 'Supports BACEN webhooks' },
    { id: 'emv_qrcode', description: 'Generates EMV QR Code payload' },
  ],
  
  permissions: 'auto',
  
  tags: ['payment', 'pix', 'bacen', 'brasil', 'qr_code'],
});