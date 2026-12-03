import { BrowserCdpSupervisorTool } from '../../../../src/domain/ecosystem/tools/BrowserCdpSupervisorTool.js';

interface SupervisorInternals {
  supervisor: unknown;
  attachedEndpoint: string | null;
}

function internals(tool: BrowserCdpSupervisorTool): SupervisorInternals {
  return tool as unknown as SupervisorInternals;
}

function connectedSupervisor(overrides: Record<string, unknown> = {}) {
  return {
    isConnected: true,
    disconnect: jest.fn().mockResolvedValue(undefined),
    navigate: jest.fn().mockResolvedValue(undefined),
    getStats: jest.fn(() => ({
      connected: true,
      frames: 1,
      oopifFrames: 0,
      consoleEntries: 0,
      consoleErrors: 0,
      dialogsPending: 0,
      dialogsHandled: 0,
      bridgeInjected: true,
    })),
    ...overrides,
  };
}

describe('BrowserCdpSupervisorTool external attachment contract', () => {
  const privateBrowserSetting = process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
  const privateGlobalSetting = process.env.ALLOW_PRIVATE_EGRESS_TARGETS;

  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
    delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
  });

  afterAll(() => {
    if (privateBrowserSetting === undefined) delete process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS;
    else process.env.ALLOW_PRIVATE_BROWSER_AUTOMATION_TARGETS = privateBrowserSetting;
    if (privateGlobalSetting === undefined) delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
    else process.env.ALLOW_PRIVATE_EGRESS_TARGETS = privateGlobalSetting;
  });

  it.each([
    ['ws://browser.example.com:9222/devtools/browser/1', 'loopback-only'],
    ['ws://10.0.0.5:9222/devtools/browser/1', 'loopback-only'],
    ['http://127.0.0.1:9222/devtools/browser/1', 'ws:// or wss://'],
    ['ws://user:secret@127.0.0.1:9222/devtools/browser/1', 'must not embed credentials'],
    ['not-a-url', 'valid ws:// or wss:// URL'],
  ])('rejects unsafe CDP endpoint %s', async (endpoint, expected) => {
    const tool = new BrowserCdpSupervisorTool();
    const result = await tool.execute({ action: 'connect', wsEndpoint: endpoint });

    expect(result).toContain('Error:');
    expect(result).toContain(expected);
    expect(internals(tool).supervisor).toBeNull();
  });

  it('reserves an attached browser for one attachment at a time', async () => {
    const tool = new BrowserCdpSupervisorTool();
    const supervisor = connectedSupervisor();
    internals(tool).supervisor = supervisor;

    const result = await tool.execute({
      action: 'connect',
      wsEndpoint: 'ws://127.0.0.1:9222/devtools/browser/2',
    });

    expect(result).toContain('Already attached');
    expect(supervisor.disconnect).not.toHaveBeenCalled();
  });

  it('declares external ownership without claiming the browser lifecycle', async () => {
    const tool = new BrowserCdpSupervisorTool();
    internals(tool).supervisor = connectedSupervisor();
    internals(tool).attachedEndpoint = 'ws://127.0.0.1:9222/devtools/browser/1';

    const result = await tool.execute({ action: 'ownership' });
    const detached = await tool.execute({ action: 'disconnect' });

    expect(result).toContain('Ownership: external');
    expect(result).toContain('Browser survives disconnect: true');
    expect(result).toContain('Attachment policy: loopback-only, one attachment at a time');
    expect(detached).toContain('The browser keeps running');
  });

  it('blocks navigation to loopback and cloud metadata targets before CDP navigates', async () => {
    const tool = new BrowserCdpSupervisorTool();
    const navigate = jest.fn().mockResolvedValue(undefined);
    internals(tool).supervisor = connectedSupervisor({ navigate });

    const metadata = await tool.execute({
      action: 'navigate',
      url: 'http://169.254.169.254/latest/meta-data/',
    });
    const loopback = await tool.execute({
      action: 'navigate',
      url: 'http://127.0.0.1:3000/admin',
    });

    expect(metadata).toContain('must not target private or loopback addresses');
    expect(loopback).toContain('must not target private or loopback addresses');
    expect(navigate).not.toHaveBeenCalled();
  });
});
