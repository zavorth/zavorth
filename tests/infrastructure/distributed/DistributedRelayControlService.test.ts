import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { RemoteMiddlewareRelay } from '../../../src/shared/infrastructure/middleware/RemoteMiddlewareRelay.js';
import { isRelayEndpointAllowed, parseRelayAllowedHosts, type RemoteRelayDecisionReceipt } from '../../../src/domain/ecosystem/application/contracts/ZavorthDistributedInterceptorContract.js';
import { DistributedRelayConfigStore } from '../../../src/infrastructure/distributed/DistributedRelayConfigStore.js';
import { DistributedRelayControlService } from '../../../src/infrastructure/distributed/DistributedRelayControlService.js';
import { buildRelayDecisionProofEvent } from '../../../src/infrastructure/distributed/DistributedRelayProofEvents.js';

describe('DistributedRelayControlService', () => {
  let root: string;
  let createdStores: DistributedRelayConfigStore[];
  let createdServices: DistributedRelayControlService[];

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-relay-'));
    createdStores = [];
    createdServices = [];
  });

  afterEach(() => {
    for (const service of createdServices.splice(0)) {
      service.dispose();
    }
    for (const store of createdStores.splice(0)) {
      store.close();
    }
    fs.rmSync(root, { recursive: true, force: true });
  });

  const ownerVerifier = {
    isOwnerOnSurface: (input: { surface: string; platformActorRef: string }): boolean =>
      input.platformActorRef === 'owner-1',
  };

  function buildControl(dbPath?: string) {
    const store = new DistributedRelayConfigStore({ dbPath: dbPath ?? path.join(root, 'relay.sqlite') });
    const chain = { attachRelay: jest.fn(), detachRelay: jest.fn() };
    const service = new DistributedRelayControlService({ store, chain, ownerVerifier });
    createdStores.push(store);
    createdServices.push(service);
    return { store, chain, service };
  }

  it('status reports nothing configured by default', () => {
    const { service } = buildControl();
    const status = service.status();
    expect(status.enabled).toBe(false);
    expect(status.attached).toBe(false);
    expect(status.endpointUrl).toBeNull();
  });

  it('denies activation for a non-owner (fail-closed, zero side effects)', () => {
    const { store, chain, service } = buildControl();
    const outcome = service.activate({
      endpointUrl: 'http://127.0.0.1:9310',
      surface: 'telegram',
      platformActorRef: 'stranger-9',
    });

    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toContain('owner');
    expect(chain.attachRelay).not.toHaveBeenCalled();
    expect(store.get()).toBeNull();
  });

  it('activates with the owner and attaches the relay to the chain', () => {
    const { store, chain, service } = buildControl();
    const outcome = service.activate({
      endpointUrl: 'http://127.0.0.1:9310',
      bearerToken: 'fleet-secret',
      surface: 'telegram',
      platformActorRef: 'owner-1',
    });

    expect(outcome.ok).toBe(true);
    expect(chain.attachRelay).toHaveBeenCalledTimes(1);
    expect(chain.attachRelay.mock.calls[0][0]).toBeInstanceOf(RemoteMiddlewareRelay);
    expect(store.get()?.enabled).toBe(true);
    expect(store.get()?.endpointUrl).toBe('http://127.0.0.1:9310');
    expect(store.get()?.bearerToken).toBe('fleet-secret');
    expect(service.status().attached).toBe(true);
  });

  it('rejects an http non-loopback endpoint at activation (never persisted)', () => {
    const { store, chain, service } = buildControl();
    const outcome = service.activate({
      endpointUrl: 'http://fleet.example.com:8080/',
      surface: 'telegram',
      platformActorRef: 'owner-1',
    });

    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toContain('loopback');
    expect(chain.attachRelay).not.toHaveBeenCalled();
    expect(store.get()).toBeNull();
  });

  it('restoreFromPersistence re-attaches the relay across a full process restart', () => {
    const dbPath = path.join(root, 'shared-relay.sqlite');

    const first = buildControl(dbPath);
    expect(
      first.service.activate({
        endpointUrl: 'http://127.0.0.1:9500',
        surface: 'telegram',
        platformActorRef: 'owner-1',
      }).ok,
    ).toBe(true);
    first.service.dispose();
    first.store.close();

    const second = buildControl(dbPath);
    const restored = second.service.restoreFromPersistence();

    expect(restored.ok).toBe(true);
    expect(second.chain.attachRelay).toHaveBeenCalledTimes(1);
    expect(second.chain.attachRelay.mock.calls[0][0]).toBeInstanceOf(RemoteMiddlewareRelay);
    expect(second.service.status().endpointUrl).toBe('http://127.0.0.1:9500');
  });

  it('restore does nothing when no config is enabled', () => {
    const { service, chain } = buildControl();
    const restored = service.restoreFromPersistence();
    expect(restored.ok).toBe(true);
    expect(chain.attachRelay).not.toHaveBeenCalled();
  });

  it('deactivate detaches the relay and persists the disabled state', () => {
    const { store, chain, service } = buildControl();
    service.activate({
      endpointUrl: 'http://127.0.0.1:9300',
      surface: 'telegram',
      platformActorRef: 'owner-1',
    });

    const outcome = service.deactivate({ surface: 'telegram', platformActorRef: 'owner-1' });

    expect(outcome.ok).toBe(true);
    expect(chain.detachRelay).toHaveBeenCalledTimes(1);
    expect(store.get()?.enabled).toBe(false);
    expect(service.status().attached).toBe(false);
  });

  it('deactivate denies a non-owner without touching the active relay', () => {
    const { chain, service } = buildControl();
    service.activate({
      endpointUrl: 'http://127.0.0.1:9300',
      surface: 'telegram',
      platformActorRef: 'owner-1',
    });

    const outcome = service.deactivate({ surface: 'telegram', platformActorRef: 'stranger-9' });

    expect(outcome.ok).toBe(false);
    expect(chain.detachRelay).not.toHaveBeenCalled();
    expect(service.status().attached).toBe(true);
  });
});

describe('Relay fleet-control allowlist (proteção SSRF / padrão SOC-2)', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-relay-allowlist-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('parses env-style allowlists (csv, semicolon, newlines, case normalized)', () => {
    expect(parseRelayAllowedHosts('relay.empresa.com, *.corp.internal;labs.internal:9443'))
      .toEqual(['relay.empresa.com', '*.corp.internal', 'labs.internal:9443']);
    expect(parseRelayAllowedHosts(undefined)).toEqual([]);
    expect(parseRelayAllowedHosts('  ,  ')).toEqual([]);
  });

  it('matches exact hosts, wildcard subdomains (apex included) and port pins', () => {
    const rules = parseRelayAllowedHosts('relay.empresa.com,*.corp.internal,labs.internal:9443');
    expect(isRelayEndpointAllowed('https://relay.empresa.com', rules)).toBe(true);
    expect(isRelayEndpointAllowed('https://db.corp.internal/x', rules)).toBe(true);
    expect(isRelayEndpointAllowed('https://corp.internal/x', rules)).toBe(true);
    expect(isRelayEndpointAllowed('https://labs.internal:9443', rules)).toBe(true);
    expect(isRelayEndpointAllowed('https://labs.internal:9000', rules)).toBe(false);
    expect(isRelayEndpointAllowed('https://outro.seg', rules)).toBe(false);
    expect(isRelayEndpointAllowed('not-a-url', rules)).toBe(false);
    expect(isRelayEndpointAllowed('http://127.0.0.1:9100', [])).toBe(true);
  });

  it('activation with a non-allowlisted endpoint is blocked without persisting or attaching', () => {
    const store = new DistributedRelayConfigStore({ dbPath: path.join(root, 'deny-list.sqlite') });
    try {
      const chain = { attachRelay: jest.fn(), detachRelay: jest.fn() };
      const service = new DistributedRelayControlService({
        store,
        chain,
        ownerVerifier: { isOwnerOnSurface: () => true },
        allowedHosts: ['relay.empresa.com'],
      });

      const outcome = service.activate({
        endpointUrl: 'https://relay-hostile.example.com',
        surface: 'telegram',
        platformActorRef: 'owner-1',
      });

      expect(outcome.ok).toBe(false);
      expect(outcome.reason).toContain('allowlist');
      expect(chain.attachRelay).not.toHaveBeenCalled();
      expect(store.get()).toBeNull();
    } finally {
      store.close();
    }
  });

  it('activation inside the allowlist attaches and persists normally', () => {
    const store = new DistributedRelayConfigStore({ dbPath: path.join(root, 'ok.sqlite') });
    try {
      const chain = { attachRelay: jest.fn(), detachRelay: jest.fn() };
      const service = new DistributedRelayControlService({
        store,
        chain,
        ownerVerifier: { isOwnerOnSurface: () => true },
        allowedHosts: ['relay.empresa.com'],
      });

      const outcome = service.activate({
        endpointUrl: 'https://relay.empresa.com:443',
        surface: 'telegram',
        platformActorRef: 'owner-1',
      });

      expect(outcome.ok).toBe(true);
      expect(chain.attachRelay).toHaveBeenCalledTimes(1);
      expect(store.get()?.endpointUrl).toBe('https://relay.empresa.com:443');
      expect(service.status().attached).toBe(true);
      service.dispose();
    } finally {
      store.close();
    }
  });

  it('restore at boot skips attachment when the persisted host left the allowlist', () => {
    const dbPath = path.join(root, 'restore.sqlite');
    const seedStore = new DistributedRelayConfigStore({ dbPath });
    seedStore.saveConfig({ endpointUrl: 'https://relay.empresa.com' });
    seedStore.setEnabled(true);
    seedStore.close();

    const store = new DistributedRelayConfigStore({ dbPath });
    try {
      const chain = { attachRelay: jest.fn(), detachRelay: jest.fn() };
      const service = new DistributedRelayControlService({
        store,
        chain,
        ownerVerifier: { isOwnerOnSurface: () => true },
        allowedHosts: ['relay.a-nova-empresa.com'],
      });

      const outcome = service.restoreFromPersistence();

      expect(outcome.ok).toBe(false);
      expect(outcome.reason).toContain('allowlist');
      expect(chain.attachRelay).not.toHaveBeenCalled();
    } finally {
      store.close();
    }
  });
});

describe('buildRelayDecisionProofEvent — formação SOC-2 do receipt no ledger', () => {
  const base: RemoteRelayDecisionReceipt = {
    dispatchId: 'dispatch-1',
    stage: 'pre_tool_call',
    decisionSource: 'remote',
    decision: 'allow',
    reason: '',
    latencyMs: 42,
    decisionHash: 'abc123',
    dispatchedAt: '2026-10-07T12:00:00.000Z',
  };

  it('um allow remoto vira evento runtime/ok com o apêndice correto do dispatch', () => {
    const event = buildRelayDecisionProofEvent({ ...base });

    expect(event.kind).toBe('runtime');
    expect(event.status).toBe('ok');
    expect(event.riskLevel).toBe('low');
    expect(event.source).toBe('distributed-relay');
    expect(event.metadata).toMatchObject({
      dispatchId: 'dispatch-1',
      decisionHash: 'abc123',
      latencyMs: 42,
      stage: 'pre_tool_call',
    });
    expect(event.title).toContain('allow');
  });

  it('um deny remoto da frota vira ok/medium (bloco proposital)', () => {
    const event = buildRelayDecisionProofEvent({ ...base, decision: 'deny', reason: 'fleet said no' });
    expect(event.status).toBe('ok');
    expect(event.riskLevel).toBe('medium');
    expect(event.summary).toContain('fleet said no');
  });

  it('um deny por falha de transporte (fail-closed) vira failed/high', () => {
    const event = buildRelayDecisionProofEvent({
      ...base,
      decisionSource: 'failure',
      decision: 'deny',
      failureCause: 'timeout',
      reason: 'Remote relay unavailable (timeout); stage pre_tool_call fails closed',
    });
    expect(event.status).toBe('failed');
    expect(event.riskLevel).toBe('high');
    expect(event.metadata?.failureCause).toBe('timeout');
  });

  it('um continue fail-soft vira info/low', () => {
    const event = buildRelayDecisionProofEvent({
      ...base,
      decisionSource: 'failure',
      decision: 'continue',
      failureCause: 'network',
    });
    expect(event.status).toBe('info');
    expect(event.riskLevel).toBe('low');
  });
});
