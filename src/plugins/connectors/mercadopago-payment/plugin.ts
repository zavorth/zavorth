/**
 * MercadoPago Payment Connector Plugin
 * 
 * Handles payment processing via MercadoPago API.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'mercadopago-payment',
  label: 'MercadoPago Payment Processor',
  version: '1.0.0',
  kind: 'connector',
  moduleKind: 'payment',
  summary: 'Processes payments via MercadoPago API with PIX support',
  description: 'Processes payments via MercadoPago API with support for PIX, refunds, and webhooks.',
  
  capabilities: [
    { id: 'payment', description: 'Process payments via MercadoPago' },
    { id: 'refund', description: 'Process refunds' },
    { id: 'partial_refund', description: 'Process partial refunds' },
    { id: 'pix', description: 'PIX instant payments' },
    { id: 'webhooks', description: 'Supports MercadoPago webhooks' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      accessToken: { 
        type: 'string', 
        format: 'secret', 
        description: 'MercadoPago Access Token' 
      },
      publicKey: { 
        type: 'string', 
        description: 'MercadoPago Public Key' 
      },
      sandbox: { 
        type: 'boolean', 
        default: false,
        description: 'Use sandbox environment' 
      },
    },
    required: ['accessToken'],
  },
  
  entrypoint: { 
    module: './mercadopago-client', 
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
  
  tags: ['payment', 'mercadopago', 'pix', 'refund', 'brazil'],
});