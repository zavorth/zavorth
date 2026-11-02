/**
 * Stripe Payment Connector Plugin
 * 
 * Handles payment processing via Stripe API.
 * Supports payments, refunds, and partial refunds.
 */

import { definePlugin } from '@zavorth/plugin-sdk';

export default definePlugin({
  id: 'stripe-payment',
  label: 'Stripe Payment Processor',
  version: '1.0.0',
  kind: 'connector',
  moduleKind: 'payment',
  summary: 'Processes payments, refunds, and partial refunds via Stripe API',
  description: 'Processes payments, refunds, and partial refunds via Stripe API with support for 3DS, idempotency keys, and webhooks',
  
  capabilities: [
    { id: 'payment', description: 'Process payments via Stripe' },
    { id: 'refund', description: 'Process refunds' },
    { id: 'partial_refund', description: 'Process partial refunds' },
    { id: 'idempotency', description: 'Supports idempotency keys' },
    { id: 'webhooks', description: 'Supports Stripe webhooks' },
    { id: '3ds', description: 'Supports 3D Secure' },
  ],
  
  permissions: 'auto',
  
  configSchema: {
    type: 'object',
    properties: {
      secretKey: { 
        type: 'string', 
        format: 'secret', 
        description: 'Stripe Secret Key (sk_live_...)' 
      },
      webhookSecret: { 
        type: 'string', 
        format: 'secret', 
        description: 'Stripe Webhook Secret (whsec_...)' 
      },
      apiVersion: { 
        type: 'string', 
        default: '2024-04-10',
        description: 'Stripe API version' 
      },
    },
    required: ['secretKey'],
  },
  
  entrypoint: { 
    module: './stripe-client', 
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
  
  tags: ['payment', 'stripe', 'refund', 'webhook'],
});