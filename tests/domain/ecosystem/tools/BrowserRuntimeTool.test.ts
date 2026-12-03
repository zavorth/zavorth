import os from 'node:os';
import path from 'node:path';

import {
  createDefaultBrowserRuntimeConfig,
  type BrowserRuntimeStatus,
  type BrowserSessionHandle,
  type BrowserSessionRequest,
} from '../../../../src/domain/browser/BrowserRuntimeContract.js';
import {
  BrowserRuntimeTool,
  type BrowserRuntimeToolOptions,
} from '../../../../src/domain/ecosystem/tools/BrowserRuntimeTool.js';

type RuntimePort = NonNullable<BrowserRuntimeToolOptions['runtime']>;

function makeHandle(sessionId: string): BrowserSessionHandle {
  return {
    sessionId,
    profileKey: 'meeting',
    purpose: 'Meeting',
    backend: 'managed',
    profileDirectory: path.join(os.tmpdir(), 'zavorth-browser-profiles', 'meeting'),
    owned: true,
    launchedAt: 1,
    lastUsedAt: 2,
    launchMode: 'headless',
  };
}

function createFakeRuntime() {
  const ensured: BrowserSessionRequest[] = [];
  const released: string[] = [];
  const pinned: string[] = [];
  const sessions = [makeHandle('live')];

  const runtime = {
    async status(): Promise<BrowserRuntimeStatus> {
      return {
        backend: 'managed',
        source: 'managed',
        available: true,
        executablePath: path.join(os.tmpdir(), 'chromium.exe'),
        version: 'Chromium 140',
        liveSessions: sessions.length,
        maxLiveBrowsers: 3,
      };
    },
    getConfig() {
      return createDefaultBrowserRuntimeConfig(path.join(os.tmpdir(), 'zavorth-workspace'));
    },
    liveSessionCount(): number {
      return sessions.length;
    },
    listSessions(): readonly BrowserSessionHandle[] {
      return sessions;
    },
    async releaseIdle(): Promise<string[]> {
      return ['idle-1'];
    },
    async release(sessionId: string): Promise<boolean> {
      released.push(sessionId);
      return sessionId === 'live';
    },
    async ensure(request: BrowserSessionRequest): Promise<{
      handle: BrowserSessionHandle;
      browser: null;
    }> {
      ensured.push(request);
      return { handle: makeHandle(request.sessionId), browser: null };
    },
    pin(sessionId: string): boolean {
      pinned.push(sessionId);
      return true;
    },
  };

  return {
    runtime: runtime as unknown as RuntimePort,
    ensured,
    released,
    pinned,
  };
}

describe('BrowserRuntimeTool', () => {
  it('reports status, live sessions, and idle releases without launching', async () => {
    const fake = createFakeRuntime();
    const tool = new BrowserRuntimeTool({ runtime: fake.runtime });

    const status = JSON.parse(await tool.execute({ action: 'status' })) as {
      status: BrowserRuntimeStatus;
      config: { backend: string };
      liveSessions: number;
    };
    expect(status.status).toMatchObject({ available: true, backend: 'managed' });
    expect(status.config.backend).toBe('auto');
    expect(status.liveSessions).toBe(1);

    const list = JSON.parse(await tool.execute({ action: 'list' })) as {
      sessions: BrowserSessionHandle[];
    };
    expect(list.sessions).toEqual([
      expect.objectContaining({ sessionId: 'live', profileKey: 'meeting' }),
    ]);
    expect(JSON.parse(await tool.execute({ action: 'release_idle' }))).toEqual({
      releasedSessionIds: ['idle-1'],
    });
    expect(JSON.parse(await tool.execute({ action: 'release', sessionId: 'live' }))).toEqual({
      sessionId: 'live',
      released: true,
    });
    expect(fake.released).toEqual(['live']);
  });

  it('forwards an explicit profile, locale, launch mode, and pin', async () => {
    const fake = createFakeRuntime();
    const tool = new BrowserRuntimeTool({ runtime: fake.runtime });
    const profileDirectory = path.join(os.tmpdir(), 'governed', 'browser-profiles', 'meeting');

    const output = JSON.parse(await tool.execute({
      action: 'ensure',
      sessionId: 's1',
      profileKey: 'meeting',
      purpose: 'zavorth-browser-automation',
      launchMode: 'headed',
      profileDirectory,
      locale: 'pt-BR',
      pin: true,
    })) as { handle: BrowserSessionHandle; pinned: boolean };

    expect(fake.ensured).toEqual([
      {
        sessionId: 's1',
        profileKey: 'meeting',
        purpose: 'zavorth-browser-automation',
        launchMode: 'headed',
        profileDirectory,
        locale: 'pt-BR',
      },
    ]);
    expect(output.handle.sessionId).toBe('s1');
    expect(output.pinned).toBe(true);
    expect(fake.pinned).toEqual(['s1']);
  });

  it('does not pin when the caller did not request protection', async () => {
    const fake = createFakeRuntime();
    const tool = new BrowserRuntimeTool({ runtime: fake.runtime });

    const output = JSON.parse(await tool.execute({
      action: 'ensure',
      sessionId: 's2',
      profileKey: 'research',
      purpose: 'extraction',
    })) as { pinned: boolean };

    expect(output.pinned).toBe(false);
    expect(fake.pinned).toEqual([]);
    expect(fake.ensured[0]).toEqual({
      sessionId: 's2',
      profileKey: 'research',
      purpose: 'extraction',
    });
  });

  it('rejects unknown actions and missing identifiers', async () => {
    const fake = createFakeRuntime();
    const tool = new BrowserRuntimeTool({ runtime: fake.runtime });

    await expect(tool.execute({ action: 'launch' })).rejects.toThrow(
      'browser_runtime action must be one of',
    );
    await expect(tool.execute({ action: 'release' })).rejects.toThrow(
      'browser_runtime sessionId is required.',
    );
    await expect(tool.execute({ action: 'ensure', sessionId: 's1' })).rejects.toThrow(
      'browser_runtime profileKey is required.',
    );
    await expect(
      tool.execute({ action: 'ensure', sessionId: 's1', profileKey: 'research' }),
    ).rejects.toThrow('browser_runtime purpose is required.');
  });
});
