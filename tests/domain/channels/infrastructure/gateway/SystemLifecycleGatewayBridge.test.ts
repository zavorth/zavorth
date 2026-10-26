import {
  SYSTEM_LIFECYCLE_EVENT_KEYS,
  SystemLifecycleBus,
  type SystemLifecycleEventKey,
  type SystemLifecycleEvents,
} from '../../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { GatewayEventBus, type GatewayEvent } from '../../../../../src/infrastructure/gateway/src/gateways/events/GatewayEventBus';
import { attachSystemLifecycleGatewayBridge } from '../../../../../src/infrastructure/gateway/src/gateways/events/lifecycleGatewayBridge';

const SAMPLE_PAYLOADS: { readonly [K in SystemLifecycleEventKey]: SystemLifecycleEvents[K] } = {
  'subsystem:registered': { subsystemId: 'llm-routes', sensitivity: 'low' },
  'config:proposed': { proposalId: 'prop-1', subsystemId: 'llm-routes', rationale: 'bridge probe' },
  'config:applied': { proposalId: 'prop-1', subsystemId: 'llm-routes', appliedAt: '2026-09-26T00:00:00.000Z' },
  'config:rolled_back': { proposalId: 'prop-1', subsystemId: 'llm-routes', reason: 'bridge probe rollback' },
  'grant:conceded': { grantId: 'grant-1', namespace: 'config:routes', scope: 'always' },
  'grant:revoked': { namespace: 'config:routes', reason: 'bridge probe revocation' },
  'trust:graduated': {
    entityId: 'skill-1',
    namespace: 'skills',
    previousTier: 'cold',
    newTier: 'warm',
    evidenceIds: [],
    graduatedAt: '2026-09-26T00:00:00.000Z',
  },
  'trust:demoted': {
    entityId: 'skill-1',
    namespace: 'skills',
    previousTier: 'warm',
    newTier: 'cold',
    demotedAt: '2026-09-26T00:00:00.000Z',
    reason: 'bridge probe demotion',
  },
};

describe('SystemLifecycle -> GatewayEventBus bridge', () => {
  it('forwards every canonical lifecycle event to gateway subscribers as system_lifecycle', async () => {
    const lifecycleBus = new SystemLifecycleBus();
    const gatewayBus = new GatewayEventBus();
    attachSystemLifecycleGatewayBridge(gatewayBus, lifecycleBus);

    const received: GatewayEvent[] = [];
    gatewayBus.subscribe('system_lifecycle', (event) => {
      received.push(event);
    });

    for (const key of SYSTEM_LIFECYCLE_EVENT_KEYS) {
      await lifecycleBus.publish(key, SAMPLE_PAYLOADS[key]);
    }

    expect(received).toHaveLength(SYSTEM_LIFECYCLE_EVENT_KEYS.length);
    for (const key of SYSTEM_LIFECYCLE_EVENT_KEYS) {
      const match = received.find(
        (event) => event.type === 'system_lifecycle' && event.lifecycleEvent === key,
      );
      expect(match).toBeDefined();
      expect(match?.type === 'system_lifecycle' && match.payload).toEqual(SAMPLE_PAYLOADS[key]);
    }
  });

  it('stops forwarding lifecycle events after the bridge is disposed', async () => {
    const lifecycleBus = new SystemLifecycleBus();
    const gatewayBus = new GatewayEventBus();
    const dispose = attachSystemLifecycleGatewayBridge(gatewayBus, lifecycleBus);

    const received: GatewayEvent[] = [];
    gatewayBus.subscribe('system_lifecycle', (event) => {
      received.push(event);
    });

    dispose();
    await lifecycleBus.publish('config:applied', SAMPLE_PAYLOADS['config:applied']);

    expect(received).toHaveLength(0);
  });

  it('does not deliver system_lifecycle to legacy-only gateway subscribers', async () => {
    const lifecycleBus = new SystemLifecycleBus();
    const gatewayBus = new GatewayEventBus();
    attachSystemLifecycleGatewayBridge(gatewayBus, lifecycleBus);

    const legacyReceived: GatewayEvent[] = [];
    gatewayBus.subscribe('gateway_ready', (event) => {
      legacyReceived.push(event);
    });

    await lifecycleBus.publish('config:applied', SAMPLE_PAYLOADS['config:applied']);
    expect(legacyReceived).toHaveLength(0);

    await gatewayBus.emit({ type: 'gateway_ready', uptime: 12 });
    expect(legacyReceived).toHaveLength(1);
  });

  it('isolates gateway handler failures from the canonical publisher', async () => {
    const lifecycleBus = new SystemLifecycleBus();
    const gatewayBus = new GatewayEventBus();
    attachSystemLifecycleGatewayBridge(gatewayBus, lifecycleBus);

    gatewayBus.subscribe('system_lifecycle', () => {
      throw new Error('gateway subscriber exploded');
    });

    await expect(
      lifecycleBus.publish('config:applied', SAMPLE_PAYLOADS['config:applied']),
    ).resolves.toBeUndefined();
  });
});
