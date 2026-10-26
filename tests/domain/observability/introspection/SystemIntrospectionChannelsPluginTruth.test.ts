import { SystemIntrospectionService } from '../../../../src/domain/observability/introspection/SystemIntrospectionService.js';
import { SystemIntrospectTool } from '../../../../src/domain/ecosystem/tools/SystemIntrospectTool.js';
import type { SystemIntrospectionView } from '../../../../src/contracts/introspection/SystemIntrospectionContract.js';

/**
 * P8/S5: the introspection channel view is the unified plugin registry's
 * activation truth — the agent reads live ground truth (which channels are
 * declared, enabled, running, failing) straight from the chat.
 */
describe('SystemIntrospection channels (P8/S5 — plugin registry ground truth)', () => {
  const pluginStates = () => [
    { id: 'alpha', label: 'ALPHA', enabled: true, primary: true, configured: true, running: true },
    { id: 'beta', label: 'BETA', enabled: true, primary: false, configured: false, running: false },
    { id: 'gamma', label: 'GAMMA', enabled: false, primary: false, configured: true, running: false },
    // A real builtin descriptor id: proves the descriptor/plugin merge.
    { id: 'telegram', label: 'Telegram', enabled: true, primary: false, configured: true, running: true },
  ];

  const service = () =>
    new SystemIntrospectionService({
      projectRoot: process.cwd(),
      channelPluginStateReader: pluginStates,
    });

  it('lists every registered plugin as a channel resource with live metadata', () => {
    const view = service().introspect({ category: 'channel' }) as SystemIntrospectionView;
    const ids = view.resources.map((r) => r.id);
    // The plugin-only channels (absent from the builtin descriptor registry)
    // appear with the unified-registry truth.
    expect(ids).toEqual(expect.arrayContaining(['alpha', 'beta', 'gamma']));

    const alpha = view.resources.find((r) => r.id === 'alpha');
    expect(alpha).toMatchObject({
      readiness: 'operational',
      summary: 'ALPHA',
      metadata: {
        pluginEnabled: true,
        pluginPrimary: true,
        pluginConfigured: true,
        pluginRunning: true,
      },
    });
    // Builtin descriptors merge with their plugin state when one exists.
    const telegram = view.resources.find((r) => r.id === 'telegram');
    expect(telegram).toBeDefined();
    expect(telegram?.metadata).toMatchObject({ pluginEnabled: true, pluginRunning: true });
  });

  it('reports an enabled-but-unconfigured plugin as unconfigured with the precise gap', () => {
    const view = service().introspect({ category: 'channel' }) as SystemIntrospectionView;
    const beta = view.resources.find((r) => r.id === 'beta');
    expect(beta?.readiness).toBe('unconfigured');
    expect(beta?.missingRequirements?.join(' ')).toMatch(/not configured/);
  });

  it('reports a catalog-disabled plugin as disabled_by_policy (the catalog is the activation authority)', () => {
    const view = service().introspect({ category: 'channel' }) as SystemIntrospectionView;
    const gamma = view.resources.find((r) => r.id === 'gamma');
    expect(gamma?.readiness).toBe('disabled_by_policy');
    expect(gamma?.missingRequirements?.join(' ')).toMatch(/declarative channel catalog/);
    expect(gamma?.metadata).toMatchObject({ pluginEnabled: false, pluginRunning: false });
  });

  it('answers through the agent-facing tool with the same ground truth', async () => {
    const tool = new SystemIntrospectTool(service());
    const raw = await tool.execute({ category: 'channel' });
    const view = JSON.parse(raw) as SystemIntrospectionView;
    const ids = view.resources.map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(['alpha', 'beta', 'gamma']));
    // The digest carries each channel with its live readiness.
    const byId = new Map(view.digest.activeChannels.map((c) => [c.id, c.readiness]));
    expect(byId.get('alpha')).toBe('operational');
    expect(byId.get('beta')).toBe('unconfigured');
    expect(byId.get('gamma')).toBe('disabled_by_policy');
  });

  it('degrades softly when the plugin-state reader is absent (descriptors intact, no crash)', () => {
    const bare = new SystemIntrospectionService({
      projectRoot: process.cwd(),
      channelPluginStateReader: () => {
        throw new Error('registry absent');
      },
    });
    const view = bare.introspect({ category: 'channel' }) as SystemIntrospectionView;
    const channels = view.resources.filter((r) => r.category === 'channel');
    expect(channels.length).toBeGreaterThan(0);
    // No plugin state reached them — they carry no plugin metadata.
    expect(channels.every((r) => !('pluginEnabled' in (r.metadata ?? {})))).toBe(true);
  });
});
