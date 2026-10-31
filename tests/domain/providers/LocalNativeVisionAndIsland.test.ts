import { describe, expect, it, beforeEach } from '@jest/globals';
import { LocalNativeVisionService } from '../../../src/domain/providers/application/services/LocalNativeVisionService.js';
import { UniversalVisionDistillerEngine } from '../../../src/domain/providers/application/services/UniversalVisionDistillerEngine.js';
import { DesktopIslandControlService } from '../../../src/domain/surface/experience/DesktopIslandControlService.js';
import { DesktopIslandControlTool } from '../../../src/domain/ecosystem/tools/DesktopIslandControlTool.js';
import { LocalVisionInspectTool } from '../../../src/domain/ecosystem/tools/LocalVisionInspectTool.js';
import { DesktopIslandSubsystem } from '../../../src/domain/surface/experience/DesktopIslandSubsystem.js';
import { SystemConfigTool } from '../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';

describe('LocalNativeVisionService', () => {
  const service = LocalNativeVisionService.getInstance();
  const sample1x1Png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );

  it('perceives an image buffer and returns a structured narrative with active window context', async () => {
    const result = await service.perceiveImage({
      data: sample1x1Png,
      mimeType: 'image/png',
      promptHint: 'Identify active window and error text',
    });

    expect(result.platform).toBeDefined();
    expect(result.engine).toBeDefined();
    expect(result.structuredNarrative).toContain('Visual Perception: Local Native OS Analysis');
    expect(result.structuredNarrative).toContain('Identify active window and error text');
  });

  it('retrieves active window context safely without throwing', () => {
    const context = service.getActiveWindowContext();
    expect(context.windowTitle).toBeDefined();
    expect(typeof context.windowTitle).toBe('string');
  });
});

describe('UniversalVisionDistillerEngine with Local Native Vision integration', () => {
  const sample1x1Png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );

  it('falls back to local native vision when no cloud vision adapter is configured', async () => {
    // Engine without external vision adapter
    const distiller = new UniversalVisionDistillerEngine({
      visionAdapter: null,
    });

    const result = await distiller.distillImage({
      data: sample1x1Png,
      mimeType: 'image/png',
      promptHint: 'Examine on-screen prompt',
    });

    expect(result.kind).toBe('image');
    expect(result.source).toContain('local_native_vision:');
    expect(result.description).toContain('Visual Perception: Local Native OS Analysis');
    expect(result.description).toContain('Examine on-screen prompt');
  });
});

describe('DesktopIslandControlService and Global Shortcuts', () => {
  let islandService: DesktopIslandControlService;

  beforeEach(() => {
    islandService = new DesktopIslandControlService();
  });

  it('manages visibility and display modes correctly', () => {
    islandService.hide();
    expect(islandService.getState().visible).toBe(false);

    islandService.show();
    expect(islandService.getState().visible).toBe(true);

    islandService.toggle();
    expect(islandService.getState().visible).toBe(false);

    islandService.setMode('panel');
    expect(islandService.getState().mode).toBe('panel');

    islandService.setHotkey('CommandOrControl+Alt+Space');
    expect(islandService.getState().hotkey).toBe('CommandOrControl+Alt+Space');
  });

  it('processes shortcut trigger payload with selection and voice intent', () => {
    const trigger = islandService.triggerShortcut({
      selectedText: 'console.log("diagnostics")',
      intentHint: 'Refactor this code to TypeScript',
      triggerMode: 'selection',
      triggeredAt: new Date().toISOString(),
    });

    expect(trigger.envelope).toContain('[Context: Selected Text]');
    expect(trigger.envelope).toContain('console.log("diagnostics")');
    expect(trigger.envelope).toContain('Refactor this code to TypeScript');
    expect(trigger.islandState.visible).toBe(true);
  });
});

describe('DesktopIslandControlTool and LocalVisionInspectTool', () => {
  it('allows agent to control island through tool execution interface', async () => {
    const tool = new DesktopIslandControlTool();

    // 1. Get state
    const stateStr = await tool.execute({ action: 'get_state' });
    const stateRes = JSON.parse(stateStr);
    expect(stateRes.ok).toBe(true);
    expect(stateRes.state.mode).toBeDefined();

    // 2. Set mode
    const modeStr = await tool.execute({ action: 'set_mode', mode: 'pinned' });
    const modeRes = JSON.parse(modeStr);
    expect(modeRes.ok).toBe(true);
    expect(modeRes.state.mode).toBe('pinned');

    // 3. Hide
    const hideStr = await tool.execute({ action: 'hide' });
    const hideRes = JSON.parse(hideStr);
    expect(hideRes.ok).toBe(true);
    expect(hideRes.state.visible).toBe(false);
  });

  it('inspects active window and screen via LocalVisionInspectTool', async () => {
    const tool = new LocalVisionInspectTool();

    const activeWinStr = await tool.execute({ action: 'get_active_window' });
    const activeWinRes = JSON.parse(activeWinStr);
    expect(activeWinRes.ok).toBe(true);
    expect(activeWinRes.activeWindow).toBeDefined();

    const captureStr = await tool.execute({
      action: 'capture_screen',
      prompt_hint: 'Verify user interface is responsive',
    });
    const captureRes = JSON.parse(captureStr);
    expect(captureRes.ok).toBe(true);
    expect(captureRes.structuredNarrative).toContain('Visual Perception');
  });
});

describe('DesktopIslandSubsystem via SystemConfigTool', () => {
  it('exposes desktop-island in system_config and allows self-modification', async () => {
    const registry = new SubsystemRegistry();
    const service = new DesktopIslandControlService();
    const subsystem = new DesktopIslandSubsystem(service);
    registry.register(subsystem);

    const configTool = new SystemConfigTool({ registry });

    // 1. List
    const listStr = await configTool.execute({ action: 'list' });
    const listRes = JSON.parse(listStr);
    expect(listRes.subsystems.some((s: { id: string }) => s.id === 'desktop-island')).toBe(true);

    // 2. Get
    const getStr = await configTool.execute({ action: 'get', subsystemId: 'desktop-island' });
    const getRes = JSON.parse(getStr);
    expect(getRes.subsystemId).toBe('desktop-island');
    expect(getRes.state.mode).toBeDefined();

    // 3. Configure
    const configStr = await configTool.execute({
      action: 'configure',
      subsystemId: 'desktop-island',
      change: {
        visible: false,
        mode: 'panel',
        autoListenMic: true,
      },
    });
    const configRes = JSON.parse(configStr);
    expect(configRes.status).toBe('applied');

    expect(service.getState().visible).toBe(false);
    expect(service.getState().mode).toBe('panel');
    expect(service.getState().autoListenMic).toBe(true);

    // 4. Validation error
    const invalidStr = await configTool.execute({
      action: 'configure',
      subsystemId: 'desktop-island',
      change: {
        mode: 'invalid_mode_xyz',
      },
    });
    const invalidRes = JSON.parse(invalidStr);
    expect(invalidRes.status).toBe('invalid');

    // 5. Snapshot and restore
    const snapshot = subsystem.snapshot();
    await subsystem.apply({ mode: 'strip' });
    expect(service.getState().mode).toBe('strip');
    await subsystem.restore(snapshot);
    expect(service.getState().mode).toBe('panel');
  });
});
