import {
  resetSystemLifecycleBus,
  getSystemLifecycleBus,
} from '../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { PluginSdkRegistry } from '../../src/domain/ecosystem/plugin-sdk/registry.js';
import { type PluginContext } from '../../src/domain/ecosystem/plugin-sdk/types.js';
import { type ZavorthPlugin } from '../../src/domain/ecosystem/plugin-sdk/types.js';
import { attachSystemLifecycleToPluginEvents } from '../../src/domain/ecosystem/plugin-sdk/lifecycleBridge.js';

const PROBE_MANIFEST = {
  name: 'lifecycle-probe',
  version: '0.1.0',
  description: 'Lifecycle bridge probe plugin',
  main: 'index.js',
  capabilities: ['lifecycle_hook' as const],
  permissions: [],
};

function createProbePlugin(
  pluginId: string,
  onInitialize: (context: PluginContext) => void,
): ZavorthPlugin {
  return {
    id: pluginId,
    manifest: PROBE_MANIFEST,
    initialize: (context) => {
      onInitialize(context);
    },
  };
}

describe('SystemLifecycle -> plugin event bus bridge', () => {
  beforeEach(() => {
    resetSystemLifecycleBus();
  });

  afterEach(() => {
    resetSystemLifecycleBus();
  });

  it('delivers canonical lifecycle events to plugins listening on their scoped event bus', async () => {
    const registry = new PluginSdkRegistry();
    const received: Array<{ event: string; payload: unknown }> = [];

    await registry.registerAndInitialize(
      createProbePlugin('probe-listener', (context) => {
        context.events.on('config:applied', (payload) => {
          received.push({ event: 'config:applied', payload });
        });
        context.events.on('grant:revoked', (payload) => {
          received.push({ event: 'grant:revoked', payload });
        });
      }),
    );

    await getSystemLifecycleBus().publish('config:applied', {
      proposalId: 'prop-9',
      subsystemId: 'llm-routes',
      appliedAt: '2026-09-26T00:00:00.000Z',
    });
    await getSystemLifecycleBus().publish('grant:revoked', {
      namespace: 'config:routes',
      reason: 'plugin bridge probe',
    });

    expect(received).toEqual([
      {
        event: 'config:applied',
        payload: {
          proposalId: 'prop-9',
          subsystemId: 'llm-routes',
          appliedAt: '2026-09-26T00:00:00.000Z',
        },
      },
      { event: 'grant:revoked', payload: { namespace: 'config:routes', reason: 'plugin bridge probe' } },
    ]);
  });

  it('keeps plugin-to-plugin custom events working alongside canonical lifecycle events', async () => {
    const registry = new PluginSdkRegistry();
    const customReceived: unknown[] = [];
    let emitterContext: PluginContext | undefined;

    await registry.registerAndInitialize(
      createProbePlugin('probe-emitter', (context) => {
        emitterContext = context;
      }),
    );
    await registry.registerAndInitialize(
      createProbePlugin('probe-receiver', (context) => {
        context.events.on('probe:custom', (payload) => {
          customReceived.push(payload);
        });
      }),
    );

    emitterContext?.events.emit('probe:custom', { from: 'probe-emitter' });
    expect(customReceived).toEqual([{ from: 'probe-emitter' }]);
  });

  it('forwards all canonical events through the dispatch and stops after dispose', async () => {
    const dispatched: Array<{ event: string; payload: unknown }> = [];
    const dispose = attachSystemLifecycleToPluginEvents((event, payload) => {
      dispatched.push({ event, payload });
    });

    await getSystemLifecycleBus().publish('subsystem:registered', {
      subsystemId: 'llm-routes',
      sensitivity: 'low',
    });
    expect(dispatched).toHaveLength(1);

    dispose();
    await getSystemLifecycleBus().publish('subsystem:registered', {
      subsystemId: 'llm-routes',
      sensitivity: 'low',
    });
    expect(dispatched).toHaveLength(1);
  });
});
