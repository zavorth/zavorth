/**
 * Payment connectors must fail closed.
 *
 * None of the Open Banking / FedNow / UPI clients speaks a real rail protocol
 * yet, so without explicit configuration they must refuse with a typed
 * NOT_CONFIGURED error instead of fabricating tokens, balances or health.
 */

import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { register as registerOpenBanking } from '../../../../../src/domain/ecosystem/infrastructure/connectors/openbanking-payment/openbanking-client.js';
import { register as registerFedNow } from '../../../../../src/domain/ecosystem/infrastructure/connectors/fednow-payment/fednow-client.js';
import { register as registerUpi } from '../../../../../src/domain/ecosystem/infrastructure/connectors/upi-payment/upi-client.js';
import type { PluginContext } from '../../../../../src/domain/ecosystem/infrastructure/connectors/types.js';

type Handler = (action: { payload: Record<string, unknown>; metadata?: { id: string } }) => Promise<Record<string, any>>;

const ENV_KEYS = [
  'OPEN_BANKING_CLIENT_ID',
  'OPEN_BANKING_CLIENT_SECRET',
  'FEDNOW_PARTICIPANT_ID',
  'FEDNOW_CERTIFICATE',
  'FEDNOW_PRIVATE_KEY',
  'FEDNOW_ROUTING_NUMBER',
  'UPI_MERCHANT_ID',
  'UPI_MERCHANT_KEY',
  'UPI_VPA',
] as const;

const savedEnv = new Map<string, string | undefined>();

async function captureHandlers(
  register: (ctx: PluginContext) => Promise<void>,
  config: Record<string, unknown> = {},
): Promise<Map<string, Handler>> {
  const handlers = new Map<string, Handler>();
  const ctx: PluginContext = {
    config,
    bindCapability: (id, handler) => {
      handlers.set(id, handler as Handler);
    },
  };
  await register(ctx);
  return handlers;
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('payment connectors fail closed when not configured', () => {
  it('Open Banking payment refuses without credentials', async () => {
    const handlers = await captureHandlers(registerOpenBanking);
    const result = await handlers.get('payment')!({
      payload: { amount: 10, currency: 'BRL', merchant: 'Store', intentId: 'intent-1' },
      metadata: { id: 'action-1' },
    });

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('NOT_CONFIGURED');
    expect(String(result.error)).toContain('NOT_CONFIGURED');
  });

  it('Open Banking health check refuses the placeholder access token', async () => {
    process.env.OPEN_BANKING_CLIENT_ID = 'test-client';
    process.env.OPEN_BANKING_CLIENT_SECRET = 'test-secret';
    const handlers = await captureHandlers(registerOpenBanking, { baseUrl: 'http://127.0.0.1:9' });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(false);
    expect(String(health.error)).toContain('NOT_CONFIGURED');
  });

  it('FedNow liquidity refuses without credentials', async () => {
    const handlers = await captureHandlers(registerFedNow);
    const result = await handlers.get('liquidity')!({
      payload: { accountId: 'acct-1' },
      metadata: { id: 'action-2' },
    });

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('NOT_CONFIGURED');
  });

  it('FedNow liquidity never invents a balance, even with credentials', async () => {
    process.env.FEDNOW_PARTICIPANT_ID = 'participant-1';
    process.env.FEDNOW_CERTIFICATE = 'test-cert';
    process.env.FEDNOW_PRIVATE_KEY = 'test-key';
    process.env.FEDNOW_ROUTING_NUMBER = '021000089';
    const handlers = await captureHandlers(registerFedNow);
    const result = await handlers.get('liquidity')!({
      payload: { accountId: 'acct-1' },
      metadata: { id: 'action-3' },
    });

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('NOT_CONFIGURED');
    expect(result.data).toBeUndefined();
  });

  it('UPI payment refuses without credentials', async () => {
    const handlers = await captureHandlers(registerUpi);
    const result = await handlers.get('payment')!({
      payload: { amount: 10, currency: 'INR', intentId: 'intent-2', payerVpa: 'payer@okbank' },
      metadata: { id: 'action-4' },
    });

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe('NOT_CONFIGURED');
  });

  it('UPI health check does not claim healthy without a reachable endpoint', async () => {
    process.env.UPI_MERCHANT_ID = 'merchant-1';
    process.env.UPI_MERCHANT_KEY = 'test-key';
    process.env.UPI_VPA = 'merchant@okbank';
    const handlers = await captureHandlers(registerUpi, { baseUrl: 'http://127.0.0.1:9' });

    const health = await handlers.get('health_check')!({ payload: {} });

    expect(health.healthy).toBe(false);
  });
});
