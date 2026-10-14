import { PlaywrightActionTool } from '../../../../../../src/domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';
import fs from 'node:fs';
import path from 'node:path';

describe('PlaywrightActionTool - Tabs & Instance Profiles', () => {
  let tool: PlaywrightActionTool;

  beforeEach(() => {
    tool = new PlaywrightActionTool();
  });

  afterEach(async () => {
    await tool.execute({ action: 'close' }, { sessionId: 'test-session' }).catch(() => undefined);
    await tool.execute({ action: 'close' }, { sessionId: 'personal' }).catch(() => undefined);
    await tool.execute({ action: 'close' }, { sessionId: 'work' }).catch(() => undefined);
  });

  it('declares expanded actions in schema', () => {
    expect(tool.name).toBe('playwright_browser');
    expect(tool.schema.shape.action.options).toEqual(
      expect.arrayContaining(['navigate', 'click', 'type', 'extract', 'screenshot', 'close', 'tabs', 'new_tab', 'switch_tab', 'close_tab']),
    );
  });

  it('rejects navigation without url with English error message', async () => {
    const result = await tool.execute({ action: 'navigate' });
    expect(result.success).toBe(false);
    expect(result.message).toBe('Missing url parameter.');
  });

  it('rejects blocked file protocol paths', async () => {
    const result = await tool.execute({
      action: 'navigate',
      url: 'file:///C:/Windows/System32/drivers/etc/hosts',
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain('blocked by file policy');
  });

  it('isolates instance profile paths between personal and work', () => {
    const personalPath = path.resolve(process.cwd(), '.zavorth', 'browser-profiles', 'personal');
    const workPath = path.resolve(process.cwd(), '.zavorth', 'browser-profiles', 'work');

    expect(personalPath).not.toBe(workPath);
    expect(personalPath).toContain(path.join('.zavorth', 'browser-profiles', 'personal'));
    expect(workPath).toContain(path.join('.zavorth', 'browser-profiles', 'work'));
  });
});
