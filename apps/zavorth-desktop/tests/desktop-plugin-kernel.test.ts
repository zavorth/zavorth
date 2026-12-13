import { afterEach, describe, expect, it } from 'vitest';
import {
  $desktopPluginKernelSnapshots,
  desktopPluginKernel,
} from '../src/core/plugins/DesktopPluginKernel';
import {
  mountDiscoveredDesktopPlugins,
  unloadDesktopRuntimePlugins,
} from '../src/presentation/zones/plugins/DesktopPluginRuntimeLoader';
import {
  $pluginSlots,
  $pluginTabs,
  resetPluginRegistryForTests,
} from '../src/core/plugins/PluginSlotRegistry';

describe('Phase 2 — DesktopPluginKernel (Per-Plugin Isolated Fibers & Hot-Reload)', () => {
  afterEach(() => {
    unloadDesktopRuntimePlugins();
    resetPluginRegistryForTests();
  });

  it('disables and re-enables one desktop plugin without tearing down sibling plugins', () => {
    mountDiscoveredDesktopPlugins([
      {
        id: 'plugin-a',
        name: 'Plugin A',
        version: '1.0.0',
        description: 'First plugin',
        pluginDir: '/plugins/a',
        manifestPath: '/plugins/a/zavorth.plugin.json',
        slots: [{ id: 'a:slot', slot: 'titlebar-right', label: 'A' }],
        tabs: [{ id: 'a:tab', title: 'Tab A', htmlContent: '<p>A</p>' }],
      },
      {
        id: 'plugin-b',
        name: 'Plugin B',
        version: '1.0.0',
        description: 'Second plugin',
        pluginDir: '/plugins/b',
        manifestPath: '/plugins/b/zavorth.plugin.json',
        slots: [{ id: 'b:slot', slot: 'titlebar-right', label: 'B' }],
        tabs: [{ id: 'b:tab', title: 'Tab B', htmlContent: '<p>B</p>' }],
      },
    ]);

    expect($pluginSlots.get()).toHaveLength(2);
    expect($pluginTabs.get()).toHaveLength(2);
    expect($desktopPluginKernelSnapshots.get()).toHaveLength(2);

    // Disable only plugin-a -> plugin-b stays mounted and untouched
    desktopPluginKernel.disable('plugin-a');
    expect($pluginSlots.get().map((s) => s.id)).toEqual(['b:slot']);
    expect($pluginTabs.get().map((t) => t.id)).toEqual(['b:tab']);
    expect(
      $desktopPluginKernelSnapshots.get().find((p) => p.id === 'plugin-a')?.state,
    ).toBe('disabled');

    // Re-enable plugin-a -> both slots & tabs are active again
    desktopPluginKernel.enable('plugin-a');
    expect($pluginSlots.get()).toHaveLength(2);
    expect($pluginTabs.get()).toHaveLength(2);
  });

  it('supports Cordis-style IoC provide/inject parking, cascade teardown, scoped events, and extend()', () => {
    const events: string[] = [];
    const childCleanup: string[] = [];

    // Consumer registers before provider -> parks until 'demo.auth' arrives
    desktopPluginKernel.register({
      id: 'consumer-plugin',
      name: 'Consumer',
      inject: ['demo.auth'],
      permissions: ['service.consume', 'event.emit'],
      apply: (ctx) => {
        const auth = ctx.getService<{ user: string }>('demo.auth');
        events.push(`consumer-up:${auth?.user ?? 'none'}`);
        ctx.on<string>('auth:ping', (msg) => {
          events.push(`ping:${msg}`);
        });
        ctx.effect(() => {
          events.push('consumer-down');
        });
      },
    });

    let snap = $desktopPluginKernelSnapshots.get();
    expect(snap.find((p) => p.id === 'consumer-plugin')?.state).toBe('parked');
    expect(snap.find((p) => p.id === 'consumer-plugin')?.missingDependencies).toEqual([
      'demo.auth',
    ]);

    // Provider activates -> provides 'demo.auth' + child fiber -> consumer auto-wakes
    desktopPluginKernel.register({
      id: 'provider-plugin',
      name: 'Provider',
      apply: (ctx) => {
        ctx.provide('demo.auth', { user: 'alice' });
        ctx.extend({
          id: 'child',
          apply: (childCtx) => {
            childCtx.effect(() => {
              childCleanup.push('child-disposed');
            });
          },
        });
      },
    });

    snap = $desktopPluginKernelSnapshots.get();
    expect(snap.find((p) => p.id === 'consumer-plugin')?.state).toBe('active');
    expect(snap.find((p) => p.id === 'provider-plugin:child')?.state).toBe('active');

    desktopPluginKernel.emit('auth:ping', 'hello');
    expect(events).toEqual(['consumer-up:alice', 'ping:hello']);

    // Disabling provider cascade-parks consumer and tears down child fiber
    desktopPluginKernel.disable('provider-plugin');
    snap = $desktopPluginKernelSnapshots.get();
    expect(snap.find((p) => p.id === 'consumer-plugin')?.state).toBe('parked');
    expect(snap.find((p) => p.id === 'provider-plugin:child')).toBeUndefined();
    expect(childCleanup).toEqual(['child-disposed']);
    expect(events).toContain('consumer-down');

    // Re-enabling provider wakes parked consumer again
    desktopPluginKernel.enable('provider-plugin');
    snap = $desktopPluginKernelSnapshots.get();
    expect(snap.find((p) => p.id === 'consumer-plugin')?.state).toBe('active');
  });
});
