import { afterEach, describe, expect, it } from 'vitest';
import { getSharedZeroTokenWatchEngine } from '../../../../src/domain/ecosystem/watches/ZeroTokenWatchEngine.js';
import { ZavorthFileWatcherTool } from '../../../../src/domain/ecosystem/tools/ZavorthFileWatcherTool.js';

describe('ZeroTokenWatchEngine and ZavorthFileWatcherTool', () => {
  afterEach(() => {
    getSharedZeroTokenWatchEngine().disposeAll();
  });

  it('shares port/command/file watches between agent tool and watch engine with zero tokens spent', async () => {
    const tool = new ZavorthFileWatcherTool();
    const out = await tool.execute({
      action: 'start',
      kind: 'port',
      target: '59999',
    });
    expect(out).toContain('Zero-token watch started');

    const engine = getSharedZeroTokenWatchEngine();
    const list = engine.list();
    expect(list).toHaveLength(1);
    expect(list[0]?.kind).toBe('port');
    expect(list[0]?.target).toBe('59999');
    expect(list[0]?.tokensSpent).toBe(0);

    await tool.execute({ action: 'pause', watch_id: list[0]!.id });
    expect(engine.list()[0]?.status).toBe('paused');

    await tool.execute({ action: 'resume', watch_id: list[0]!.id });
    expect(engine.list()[0]?.status).toBe('idle');

    await tool.execute({ action: 'stop', watch_id: list[0]!.id });
    expect(engine.list()).toHaveLength(0);
  });
});
