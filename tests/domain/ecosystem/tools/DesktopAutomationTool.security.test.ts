
import { execFile } from 'child_process';
import { DesktopAutomationTool } from '../../../../src/domain/ecosystem/tools/DesktopAutomationTool';

jest.mock('child_process', () => ({
  execFile: jest.fn(),
}));

describe('DesktopAutomationTool security filter', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('blocks automation against shell and console windows before invoking PowerShell', async () => {
    const result = await new DesktopAutomationTool().execute({
      action: 'focus-window',
      windowTitle: 'Windows PowerShell',
    });

    expect(result).toContain('Desktop automation blocked');
    expect(execFile).not.toHaveBeenCalled();
  });

  it('blocks launcher shortcuts that could bypass command policy', async () => {
    const result = await new DesktopAutomationTool().execute({
      action: 'press-key',
      windowTitle: 'Notepad',
      payload: 'Win+R',
    });

    expect(result).toContain('Launcher/shell shortcut is not allowed');
    expect(execFile).not.toHaveBeenCalled();
  });
});

