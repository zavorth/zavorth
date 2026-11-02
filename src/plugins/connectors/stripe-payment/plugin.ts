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
  
  tags: ['payment', 'stripe', 'refund', 'webhook'],
});