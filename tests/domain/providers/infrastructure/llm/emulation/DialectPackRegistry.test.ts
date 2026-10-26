import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  DialectPackRegistry,
  validateToolDialectManifest,
} from '../../../../../../src/domain/providers/infrastructure/llm/emulation/DialectPackRegistry.js';
import { ZavorthUniversalToolCallingAdapterService } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';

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

describe('DialectPackRegistry manifest DSL (F8)', () => {
  let configDir: string;
  let learnedDir: string;

  beforeEach(() => {
    DialectPackRegistry.resetForTests();
    configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dialects-config-'));
    learnedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-dialects-learned-'));
  });

  afterEach(() => {
    DialectPackRegistry.resetForTests();
    fs.rmSync(configDir, { recursive: true, force: true });
    fs.rmSync(learnedDir, { recursive: true, force: true });
  });

  const writeConfig = (fileName: string, content: unknown): void => {
    fs.writeFileSync(path.join(configDir, fileName), JSON.stringify(content), 'utf8');
  };

  const writeLearned = (fileName: string, content: unknown): void => {
    fs.writeFileSync(path.join(learnedDir, fileName), JSON.stringify(content), 'utf8');
  };

  it('loads a sections-only manifest that stays invisible to the legacy pack view', () => {
    writeConfig('structural.json', {
      id: 'structural',
      sections: [
        {
          open: '```',
          close: '```',
          mode: 'name-tag-json-args',
          nameTag: 'tool_name',
          argsTag: 'parameters',
        },
        { mode: 'json-scan' },
      ],
    });
    const registry = DialectPackRegistry.getInstance({ packsDir: configDir, learnedDir: null });
    expect(registry.getPacks()).toHaveLength(0);

    const manifests = registry.getManifests();
    expect(manifests).toHaveLength(1);
    expect(manifests[0]?.id).toBe('structural');
    expect(manifests[0]?.nameKeys).toEqual([]);
    expect(manifests[0]?.sections).toHaveLength(2);

    const [tagged, inline] = manifests[0]?.sections ?? [];
    expect(tagged?.mode).toBe('name-tag-json-args');
    expect(tagged?.open).toBe('```');
    expect(tagged?.close).toBe('```');
    expect(tagged?.nameTag).toBe('tool_name');
    expect(tagged?.argsTag).toBe('parameters');
    // Documented defaults are materialized on normalized sections.
    expect(tagged?.valueCoercion).toBe('typed');
    expect(tagged?.allowNesting).toBe(true);

    expect(inline?.mode).toBe('json-scan');
    expect(inline?.open).toBe('');
    expect(inline?.close).toBe('');
    expect(inline?.valueCoercion).toBe('typed');
    expect(inline?.allowNesting).toBe(true);
  });

  it('surfaces legacy key-based packs through both views', () => {
    writeConfig('legacy.json', {
      id: 'legacy',
      nameKeys: ['func'],
      argsKeys: ['params'],
      markers: ['"func"'],
      trusted: true,
    });
    const registry = DialectPackRegistry.getInstance({ packsDir: configDir, learnedDir: null });
    const packs = registry.getPacks();
    expect(packs).toHaveLength(1);
    expect(packs[0]).toEqual({
      id: 'legacy',
      nameKeys: ['func'],
      argsKeys: ['params'],
      markers: ['"func"'],
      trusted: true,
    });

    const manifests = registry.getManifests();
    expect(manifests).toHaveLength(1);
    expect(manifests[0]?.id).toBe('legacy');
    expect(manifests[0]?.nameKeys).toEqual(['func']);
    expect(manifests[0]?.argsKeys).toEqual(['params']);
    expect(manifests[0]?.markers).toEqual(['"func"']);
    expect(manifests[0]?.trusted).toBe(true);
    expect(manifests[0]?.sections).toEqual([]);
  });

  it('skips manifest files whose sections are incomplete and never throws', () => {
    writeConfig('broken.json', {
      id: 'broken',
      sections: [{ open: '<tool>', close: '</tool>', mode: 'name-tag-json-args', nameTag: 'name' }],
    });
    const registry = DialectPackRegistry.getInstance({ packsDir: configDir, learnedDir: null });
    expect(() => registry.getManifests()).not.toThrow();
    expect(registry.getManifests()).toHaveLength(0);
    expect(registry.getPacks()).toHaveLength(0);
  });

  it('skips manifest files declaring an unknown section mode', () => {
    writeConfig('weird.json', {
      id: 'weird',
      sections: [{ open: '<x>', close: '</x>', mode: 'telepathy' }],
    });
    const registry = DialectPackRegistry.getInstance({ packsDir: configDir, learnedDir: null });
    expect(registry.getManifests()).toHaveLength(0);
    expect(registry.getPacks()).toHaveLength(0);
  });

  it('resolves duplicate ids with config-tier precedence over learned', () => {
    writeLearned('dup.json', { id: 'dup', nameKeys: ['learned_key'], trusted: false });
    writeConfig('dup.json', { id: 'dup', nameKeys: ['config_key'], trusted: true });
    const registry = DialectPackRegistry.getInstance({ packsDir: configDir, learnedDir });
    const manifests = registry.getManifests();
    expect(manifests).toHaveLength(1);
    expect(manifests[0]?.trusted).toBe(true);
    expect(manifests[0]?.nameKeys).toEqual(['config_key']);
  });

  it('validates manifests: defaults, rejections and normalization', () => {
    expect(validateToolDialectManifest(null)).toEqual({ ok: false, errors: ['not an object'] });
    expect(validateToolDialectManifest([])).toEqual({ ok: false, errors: ['not an object'] });
    expect(validateToolDialectManifest('nope')).toEqual({ ok: false, errors: ['not an object'] });

    const noId = validateToolDialectManifest({});
    expect(noId.ok).toBe(false);
    if (!noId.ok) {
      expect(noId.errors).toContain('missing string id');
      expect(noId.errors).toContain('declares neither nameKeys nor sections');
    }

    const idOnly = validateToolDialectManifest({ id: 'x' });
    expect(idOnly.ok).toBe(false);
    if (!idOnly.ok) {
      expect(idOnly.errors).toEqual(['declares neither nameKeys nor sections']);
    }

    const mixed = validateToolDialectManifest({
      id: '  mixed  ',
      trusted: true,
      priority: -3,
      gated: true,
      markers: ['"fn"'],
      nameKeys: ['fn'],
      argsKeys: ['args'],
      sections: [{ open: '```', close: '```', mode: 'json-scan' }],
    });
    expect(mixed.ok).toBe(true);
    if (mixed.ok) {
      expect(mixed.manifest.id).toBe('mixed');
      expect(mixed.manifest.trusted).toBe(true);
      expect(mixed.manifest.priority).toBe(-3);
      expect(mixed.manifest.gated).toBe(true);
      expect(mixed.manifest.markers).toEqual(['"fn"']);
      expect(mixed.manifest.nameKeys).toEqual(['fn']);
      expect(mixed.manifest.argsKeys).toEqual(['args']);
      expect(mixed.manifest.sections).toHaveLength(1);
      expect(mixed.manifest.sections[0]?.valueCoercion).toBe('typed');
      expect(mixed.manifest.sections[0]?.allowNesting).toBe(true);
    }

    const defaults = validateToolDialectManifest({ id: 'defaults', sections: [{ mode: 'json-scan' }] });
    expect(defaults.ok).toBe(true);
    if (defaults.ok) {
      expect(defaults.manifest.trusted).toBe(false);
      expect(defaults.manifest.priority).toBe(0);
      expect(defaults.manifest.gated).toBe(false);
      expect(defaults.manifest.markers).toEqual([]);
      expect(defaults.manifest.nameKeys).toEqual([]);
      expect(defaults.manifest.argsKeys).toEqual([]);
    }
  });

  it('lets the alphabetically later file win within the same directory tier', () => {
    writeConfig('a-first.json', { id: 'same', nameKeys: ['first'] });
    writeConfig('b-second.json', { id: 'same', nameKeys: ['second'] });
    const registry = DialectPackRegistry.getInstance({ packsDir: configDir, learnedDir: null });
    const manifests = registry.getManifests();
    expect(manifests).toHaveLength(1);
    expect(manifests[0]?.nameKeys).toEqual(['second']);
  });
});
