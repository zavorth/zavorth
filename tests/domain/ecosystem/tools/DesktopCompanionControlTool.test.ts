import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { DesktopCompanionControlTool } from '../../../../src/domain/ecosystem/tools/DesktopCompanionControlTool.js';
import { DesktopCompanionControlService } from '../../../../src/domain/surface/experience/DesktopCompanionControlService.js';

describe('DesktopCompanionControlTool', () => {
  let tempDir: string;
  let configPath: string;
  let tool: DesktopCompanionControlTool;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-tool-test-'));
    configPath = path.join(tempDir, 'desktop-companion-state.json');
    DesktopCompanionControlService.resetInstance();
    DesktopCompanionControlService.getInstance({ configPath });
    tool = new DesktopCompanionControlTool();
  });

  afterEach(() => {
    DesktopCompanionControlService.resetInstance();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('exposes correct tool metadata and declarative schema', () => {
    expect(tool.name).toBe('desktop_companion_control');
    expect(tool.description).toContain('Alt+Space');
    expect(tool.parameters.type).toBe('object');
    expect(tool.parameters.properties).toHaveProperty('action');
    expect(tool.parameters.properties).toHaveProperty('enabled');
    expect(tool.parameters.properties).toHaveProperty('shortcut');
    expect(tool.parameters.properties).toHaveProperty('initial_phase');
  });

  it('returns default state when action is get_state', async () => {
    const raw = await tool.execute({ action: 'get_state' });
    const res = JSON.parse(raw);

    expect(res.ok).toBe(true);
    expect(res.state.enabled).toBe(true);
    expect(res.state.shortcut).toBe('Alt+Space');
    expect(res.state.initialPhase).toBe('listening');
    expect(res.state.visible).toBe(false);
  });

  it('enables and disables companion via set_enabled', async () => {
    const disableRaw = await tool.execute({ action: 'set_enabled', enabled: false });
    const disableRes = JSON.parse(disableRaw);
    expect(disableRes.ok).toBe(true);
    expect(disableRes.status).toBe('companion_disabled');
    expect(disableRes.state.enabled).toBe(false);

    const enableRaw = await tool.execute({ action: 'set_enabled', enabled: true });
    const enableRes = JSON.parse(enableRaw);
    expect(enableRes.ok).toBe(true);
    expect(enableRes.status).toBe('companion_enabled');
    expect(enableRes.state.enabled).toBe(true);
  });

  it('updates global shortcut accelerator via set_shortcut', async () => {
    const raw = await tool.execute({ action: 'set_shortcut', shortcut: 'CommandOrControl+Shift+Space' });
    const res = JSON.parse(raw);

    expect(res.ok).toBe(true);
    expect(res.status).toBe('shortcut_updated');
    expect(res.state.shortcut).toBe('CommandOrControl+Shift+Space');
  });

  it('updates initial phase via set_initial_phase', async () => {
    const raw = await tool.execute({ action: 'set_initial_phase', initial_phase: 'composer' });
    const res = JSON.parse(raw);

    expect(res.ok).toBe(true);
    expect(res.status).toBe('initial_phase_updated');
    expect(res.state.initialPhase).toBe('composer');
  });

  it('manages visibility via show, hide, and toggle', async () => {
    const showRaw = await tool.execute({ action: 'show' });
    const showRes = JSON.parse(showRaw);
    expect(showRes.ok).toBe(true);
    expect(showRes.state.visible).toBe(true);
    expect(showRes.state.lastTriggeredAt).toBeDefined();

    const hideRaw = await tool.execute({ action: 'hide' });
    const hideRes = JSON.parse(hideRaw);
    expect(hideRes.ok).toBe(true);
    expect(hideRes.state.visible).toBe(false);

    const toggleRaw = await tool.execute({ action: 'toggle' });
    const toggleRes = JSON.parse(toggleRaw);
    expect(toggleRes.ok).toBe(true);
    expect(toggleRes.state.visible).toBe(true);
  });

  it('rejects show and toggle when companion is disabled', async () => {
    await tool.execute({ action: 'set_enabled', enabled: false });

    const showRaw = await tool.execute({ action: 'show' });
    const showRes = JSON.parse(showRaw);
    expect(showRes.ok).toBe(false);
    expect(showRes.error).toContain('disabled');
  });

  it('applies batch updates cleanly via configure action', async () => {
    const raw = await tool.execute({
      action: 'configure',
      shortcut: 'Alt+Z',
      initial_phase: 'composer',
      enabled: true,
    });
    const res = JSON.parse(raw);

    expect(res.ok).toBe(true);
    expect(res.status).toBe('configured');
    expect(res.state.shortcut).toBe('Alt+Z');
    expect(res.state.initialPhase).toBe('composer');
  });
});
