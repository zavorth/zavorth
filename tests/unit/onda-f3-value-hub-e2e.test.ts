import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../src/bootstrap/ServiceTokens.js';
import { registerCanonicalDecisionAndTelemetryServices } from '../../src/bootstrap/decisionAndTelemetryComposition.js';
import { SqliteValueHubStore } from '../../src/domain/value-hub/infrastructure/SqliteValueHubStore.js';
import { DisposableVirtualCardService } from '../../src/domain/governance/infrastructure/transaction/DisposableVirtualCardService.js';
import { PixPayloadGenerator } from '../../src/domain/governance/infrastructure/transaction/connectors/pix/PixPayloadGenerator.js';
import { PixMultiSurfaceNegotiator } from '../../src/domain/value-hub/chat/PixMultiSurfaceNegotiator.js';

describe('Onda F3: Value Hub SQLite Store, Virtual Cards & PIX End-to-End', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await ServiceRegistry.disposeAll();
    ServiceRegistry.resetForTests();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('registers ValueHubStore, DisposableVirtualCardService, and PixMultiSurfaceNegotiator in ServiceRegistry', { timeout: 15000 }, () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f3-'));
    tempDirs.push(tmpDir);

    registerCanonicalDecisionAndTelemetryServices({
      decisionDbPath: path.join(tmpDir, 'decisions.sqlite'),
      valueHubDbPath: path.join(tmpDir, 'value-hub.sqlite'),
    });

    expect(ServiceRegistry.has(ServiceTokens.ValueHubStore)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.DisposableVirtualCardService)).toBe(true);
    expect(ServiceRegistry.has(ServiceTokens.PixMultiSurfaceNegotiator)).toBe(true);
  });

  it('persists spending buckets, disposable virtual cards, and PIX charges in SqliteValueHubStore', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f3-store-'));
    tempDirs.push(tmpDir);
    const store = new SqliteValueHubStore(path.join(tmpDir, 'value-hub.sqlite'));
    try {

    const buckets = store.listBuckets();
    expect(buckets.length).toBeGreaterThanOrEqual(1);
    expect(buckets[0]?.id).toBe('default');

    const cardService = new DisposableVirtualCardService();
    const grant = cardService.issueCard({
      personaId: 'ops',
      merchantDomain: 'cloud.example.com',
      maxAmount: 200,
      currency: 'BRL',
    });
    const savedCard = store.saveCard(grant);
    expect(savedCard.burned).toBe(false);
    expect(store.burnCard(savedCard.grantId)).toBe(true);
    expect(store.listCards()[0]?.burned).toBe(true);

    const emv = PixPayloadGenerator.generateEmvPayload({
      key: 'pix@zavorth.local',
      amount: 75.5,
      merchantName: 'Zavorth',
      merchantCity: 'Sao Paulo',
    });
    const charge = {
      txid: emv.txid,
      amount: 75.5,
      currency: 'BRL',
      merchantName: 'Zavorth',
      pixKey: 'pix@zavorth.local',
      emvPayload: emv.emvPayload,
      copiaECola: emv.copiaECola,
      qrVisual: PixPayloadGenerator.renderTerminalQrVisual(emv.copiaECola),
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      status: 'pending' as const,
    };
    store.savePixCharge(charge);
    const negotiator = new PixMultiSurfaceNegotiator();
    const webPayload = negotiator.negotiate(charge, 'web');
    expect(webPayload.surface).toBe('web');

    expect(store.updatePixChargeStatus(emv.txid, 'paid', 'E2E123')).toBe(true);
      expect(store.listPixCharges()[0]?.status).toBe('paid');
    } finally {
      store.close();
    }
  });
});
