import { describe, it, expect, afterEach } from '@jest/globals';
import { SystemIntrospectionService } from '../../../../src/domain/observability/introspection/SystemIntrospectionService.js';
import { SystemIntrospectTool } from '../../../../src/domain/ecosystem/tools/SystemIntrospectTool.js';
import { UiExtensionTool } from '../../../../src/domain/ecosystem/tools/UiExtensionTool.js';
import { UiExtensionRegistry } from '../../../../src/domain/surface/ui-extensions/UiExtensionRegistry.js';
import type { SystemIntrospectionView } from '../../../../src/contracts/introspection/SystemIntrospectionContract.js';

describe('SystemIntrospect Visual Components & Custom UI Slots Suite', () => {
  const uiRegistry = UiExtensionRegistry.getInstance();
  const testExtensionIds: string[] = [];

  afterEach(() => {
    for (const id of testExtensionIds) {
      uiRegistry.unregister(id);
    }
    testExtensionIds.length = 0;
  });

  it('scans visual components across desktop and dashboard screens', () => {
    const service = new SystemIntrospectionService({ projectRoot: process.cwd() });
    const visualResources = service.scanVisualComponents();

    expect(visualResources.length).toBeGreaterThan(0);

    const first = visualResources[0];
    expect(first.category).toBe('visual_component');
    expect(first.readiness).toBe('operational');
    expect(first.sourceFiles).toBeDefined();
    expect(first.sourceFiles!.length).toBe(1);
    expect(first.metadata).toBeDefined();
    expect(['desktop', 'web_dashboard']).toContain(first.metadata!.surface);

    // Verify desktop component discovered
    const desktopComponent = visualResources.find((r) => r.metadata?.surface === 'desktop');
    expect(desktopComponent).toBeDefined();
    expect(desktopComponent!.id).toContain('visual_component:apps/zavorth-desktop');

    // Verify web dashboard component discovered
    const webComponent = visualResources.find((r) => r.metadata?.surface === 'web_dashboard');
    expect(webComponent).toBeDefined();
    expect(webComponent!.id).toContain('visual_component:src/ai-gateway');
  });

  it('filters resources by category visual_component via SystemIntrospectTool', async () => {
    const service = new SystemIntrospectionService({ projectRoot: process.cwd() });
    const tool = new SystemIntrospectTool(service);

    const rawResult = await tool.execute({
      category: 'visual_component',
    });

    const view = JSON.parse(rawResult) as SystemIntrospectionView;
    expect(view.digest).toBeDefined();
    expect(view.resources.length).toBeGreaterThan(0);
    expect(view.resources.every((r) => r.category === 'visual_component')).toBe(true);

    const sample = view.resources[0];
    expect(sample.id).toMatch(/^visual_component:/);
    expect(sample.readiness).toBe('operational');
  });

  it('registers and retrieves custom slot UI extensions with arbitrary surface.region syntax', async () => {
    const tool = new UiExtensionTool();
    const customSlot = 'mobile.card';
    const extId = `custom-slot-test-${Date.now()}`;
    testExtensionIds.push(extId);

    const registerResult = await tool.execute({
      action: 'register',
      id: extId,
      slot: customSlot,
      title: 'Custom Mobile Card',
      componentCode: 'export default function CustomCard() { return <div>Card Content</div>; }',
      description: 'Dynamic widget on a custom mobile surface slot',
    });

    const parsed = JSON.parse(registerResult) as {
      status: string;
      extension: { id: string; slot: string; title: string };
    };
    expect(parsed.status).toBe('success');
    expect(parsed.extension.id).toBe(extId);
    expect(parsed.extension.slot).toBe(customSlot);

    const registered = uiRegistry.get(extId);
    expect(registered).toBeDefined();
    expect(registered!.slot).toBe(customSlot);
    expect(registered!.title).toBe('Custom Mobile Card');

    // Verify inspect action returns the custom slot extension
    const inspectResult = await tool.execute({
      action: 'inspect',
      id: extId,
    });
    const parsedInspect = JSON.parse(inspectResult) as { status: string; extension: { slot: string } };
    expect(parsedInspect.status).toBe('success');
    expect(parsedInspect.extension.slot).toBe(customSlot);
  });
});
