import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DialectPackRegistry } from '../../../../src/domain/providers/infrastructure/llm/emulation/DialectPackRegistry.js';
import { ZavorthUniversalToolCallingAdapterService } from '../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';

describe('DialectPackRegistry + dialect-pack extraction', () => {
  let dir: string;

  beforeEach(() => {
    DialectPackRegistry.resetForTests();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dialects-'));
  });

  afterEach(() => {
    DialectPackRegistry.resetForTests();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const writePack = (fileName: string, content: unknown): void => {
    fs.writeFileSync(path.join(dir, fileName), JSON.stringify(content), 'utf8');
  };

  it('extracts a tool call using a user-provided dialect pack', () => {
    writePack('legacy-func.json', {
      id: 'legacy-func',
      nameKeys: ['func'],
      argsKeys: ['params'],
      markers: ['"func"'],
    });
    const adapter = new ZavorthUniversalToolCallingAdapterService();
    const result = adapter.extractToolInvocations('sure: {"func": "get_time", "params": {"tz": "UTC"}}', {
      offeredTools: ['get_time'],
      packRegistry: DialectPackRegistry.getInstance({ packsDir: dir }),
    });
    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0]?.name).toBe('get_time');
    expect(result.toolCalls[0]?.parameters).toEqual({ tz: 'UTC' });
    expect(result.dialects).toContain('pack:legacy-func');
  });

  it('ignores jason files without a usable id or nameKeys', () => {
    writePack('bad.json', { foo: 'bar' });
    expect(DialectPackRegistry.getInstance({ packsDir: dir }).getPacks()).toHaveLength(0);
  });

  it('drops pack extractions that name tools not offered this turn', () => {
    writePack('legacy-func.json', {
      id: 'legacy-func',
      nameKeys: ['func'],
      argsKeys: ['params'],
    });
    const adapter = new ZavorthUniversalToolCallingAdapterService();
    const result = adapter.extractToolInvocations('{"func": "not_a_tool", "params": {}}', {
      offeredTools: ['get_time'],
      packRegistry: DialectPackRegistry.getInstance({ packsDir: dir }),
    });
    expect(result.hasToolCalls).toBe(false);
    expect(result.droppedByGrounding).toBe(1);
  });

  it('hot-reloads a pack file when its content changes', async () => {
    writePack('hot.json', { id: 'hot', nameKeys: ['func'] });
    const registry = DialectPackRegistry.getInstance({ packsDir: dir });
    expect(registry.getPacks()[0]?.nameKeys).toEqual(['func']);
    writePack('hot.json', { id: 'hot', nameKeys: ['tool_name'] });
    fs.utimesSync(path.join(dir, 'hot.json'), new Date(), new Date(Date.now() + 5000));
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(registry.getPacks()[0]?.nameKeys).toEqual(['tool_name']);
  });
});
