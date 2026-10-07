import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { RemoteMiddlewareRelay } from '../../../src/infrastructure/middleware/RemoteMiddlewareRelay.js';
import { DistributedRelayConfigStore } from '../../../src/services/distributed/DistributedRelayConfigStore.js';
import { DistributedRelayControlService } from '../../../src/services/distributed/DistributedRelayControlService.js';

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
