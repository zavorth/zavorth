import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { UiExtensionRegistry } from '../../../../src/domain/surface/ui-extensions/UiExtensionRegistry.js';
import { compileDynamicComponent } from '../../../../src/domain/surface/ui-extensions/DynamicComponentCompiler.js';
import { SystemIntrospectionService } from '../../../../src/domain/observability/introspection/SystemIntrospectionService.js';
import { SystemLifecycleBus } from '../../../../src/domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import type { UiExtensionDescriptor } from '../../../../src/contracts/ui/UiExtensionContract.js';

describe('UiExtensionPersistenceCompiler', () => {
  let tmpDir: string;
  let persistencePath: string;
  let bus: SystemLifecycleBus;
  let registry: UiExtensionRegistry;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-ui-ext-test-'));
    persistencePath = path.join(tmpDir, 'ui-extensions.json');
    bus = new SystemLifecycleBus();
    registry = new UiExtensionRegistry({
      lifecycleBus: bus,
      persistencePath,
    });
    UiExtensionRegistry.setInstanceForTesting(registry);
  });

  afterEach(() => {
    UiExtensionRegistry.setInstanceForTesting(null);
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('persists registered extension to disk and restores it across fresh instances', () => {
    const descriptor: UiExtensionDescriptor = {
      id: 'custom-card-test',
      slot: 'desktop.card',
      title: 'Custom Test Card',
      description: 'Card rendered dynamically from persisted disk',
      componentCode: 'export default function TestComp() { return <div>Live Dynamic UI</div>; }',
      enabled: true,
      createdAt: new Date().toISOString(),
    };

    registry.register(descriptor);

    expect(fs.existsSync(persistencePath)).toBe(true);
    const rawContent = fs.readFileSync(persistencePath, 'utf8');
    expect(rawContent).toContain('custom-card-test');
    expect(rawContent).toContain('desktop.card');

    // Create a fresh instance reading from the same disk path
    const freshInstance = new UiExtensionRegistry({
      lifecycleBus: bus,
      persistencePath,
    });

    const retrieved = freshInstance.get('custom-card-test');
    expect(retrieved).toBeDefined();
    expect(retrieved?.title).toBe('Custom Test Card');
    expect(retrieved?.componentCode).toContain('Live Dynamic UI');
  });

  it('is discovered by SystemIntrospectionService under category ui_extension', async () => {
    const descriptor: UiExtensionDescriptor = {
      id: 'dashboard-widget-audit',
      slot: 'dashboard.widget',
      title: 'Audit Widget',
      description: 'Widget for audit telemetry',
      enabled: true,
    };

    registry.register(descriptor);

    const introspection = new SystemIntrospectionService();
    const resources = await introspection.collectAllResources();
    const found = resources.find((r) => r.id === 'ui_ext:dashboard-widget-audit');

    expect(found).toBeDefined();
    expect(found?.category).toBe('ui_extension');
    expect(found?.readiness).toBe('operational');
    expect(found?.summary).toContain('Audit Widget (dashboard.widget)');
  });

  it('compiles valid TSX componentCode and renders React element cleanly', () => {
    const tsxCode = `
      import React, { useState } from 'react';
      export default function CounterComponent(props: { initial?: number }) {
        const [count, setCount] = useState(props.initial ?? 0);
        return (
          <div className="counter-box">
            <span>Count: {count}</span>
            <button onClick={() => setCount(c => c + 1)}>Increment</button>
          </div>
        );
      }
    `;

    const Component = compileDynamicComponent(tsxCode);
    expect(typeof Component).toBe('function');

    const element = React.createElement(Component, { initial: 10 });
    expect(element).toBeDefined();
    expect(element.props.initial).toBe(10);
  });

  it('traps component failure and publishes ui:extension_failed on the lifecycle bus', (done) => {
    bus.subscribe('ui:extension_failed', (event) => {
      expect(event.id).toBe('failing-card');
      expect(event.slot).toBe('desktop.card');
      expect(event.error).toContain('Fatal render crash');
      done();
    });

    registry.recordFailure('failing-card', 'desktop.card', new Error('Fatal render crash'));
  });
});
