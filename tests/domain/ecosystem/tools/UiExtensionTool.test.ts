import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UiExtensionTool } from '../../../../src/domain/ecosystem/tools/UiExtensionTool.js';
import { UiExtensionRegistry } from '../../../../src/domain/surface/ui-extensions/UiExtensionRegistry.js';

describe('UiExtensionTool Unit Suite', () => {
  let registry: UiExtensionRegistry;
  let tool: UiExtensionTool;
  let tempPath: string;

  beforeEach(() => {
    tempPath = path.join(os.tmpdir(), `test-ui-ext-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.json`);
    registry = new UiExtensionRegistry({ persistencePath: tempPath });
    tool = new UiExtensionTool(registry);
  });

  afterEach(() => {
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // Safe cleanup
      }
    }
  });

  it('registers a UI extension with componentCode and metadata', async () => {
    const resRaw = await tool.execute({
      action: 'register',
      id: 'test-card-1',
      slot: 'desktop.card',
      title: 'Performance Card',
      description: 'Monitors real-time inference latency',
      componentCode: 'export default function Card() { return <div>Live</div>; }',
    });

    const res = JSON.parse(resRaw);
    expect(res.status).toBe('success');
    expect(res.extension.id).toBe('test-card-1');
    expect(res.extension.slot).toBe('desktop.card');
    expect(res.extension.componentCode).toContain('export default function');
    expect(res.extension.metadata.componentCode).toContain('export default function');

    const stored = registry.get('test-card-1');
    expect(stored).not.toBeNull();
    expect(stored?.title).toBe('Performance Card');
  });

  it('lists extensions by slot and lists all extensions', async () => {
    await tool.execute({
      action: 'register',
      id: 'card-1',
      slot: 'desktop.card',
      title: 'Card 1',
    });
    await tool.execute({
      action: 'register',
      id: 'tab-1',
      slot: 'dashboard.tab',
      title: 'Tab 1',
    });

    const slotListRaw = await tool.execute({
      action: 'list',
      slot: 'desktop.card',
    });
    const slotList = JSON.parse(slotListRaw);
    expect(slotList.status).toBe('success');
    expect(slotList.count).toBe(1);
    expect(slotList.extensions[0].id).toBe('card-1');

    const allListRaw = await tool.execute({ action: 'list' });
    const allList = JSON.parse(allListRaw);
    expect(allList.count).toBe(2);
  });

  it('retrieves an extension by id', async () => {
    await tool.execute({
      action: 'register',
      id: 'modal-1',
      slot: 'desktop.modal',
      title: 'Settings Modal',
    });

    const getRaw = await tool.execute({
      action: 'get',
      id: 'modal-1',
    });
    const getRes = JSON.parse(getRaw);
    expect(getRes.status).toBe('success');
    expect(getRes.extension.title).toBe('Settings Modal');
  });

  it('unregisters an extension cleanly', async () => {
    await tool.execute({
      action: 'register',
      id: 'temp-ext',
      slot: 'desktop.sidebar',
      title: 'Sidebar Item',
    });

    const unregRaw = await tool.execute({
      action: 'unregister',
      id: 'temp-ext',
    });
    const unregRes = JSON.parse(unregRaw);
    expect(unregRes.status).toBe('success');
    expect(unregRes.removed).toBe(true);
    expect(registry.get('temp-ext')).toBeNull();
  });

  it('returns error for invalid action', async () => {
    const resRaw = await tool.execute({ action: 'invalid_action' });
    const res = JSON.parse(resRaw);
    expect(res.status).toBe('error');
    expect(res.message).toContain('Unknown action');
  });
});
