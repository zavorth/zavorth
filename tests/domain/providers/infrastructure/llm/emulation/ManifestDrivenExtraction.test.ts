import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CanonicalToolExtractionPipeline,
  type ExtractionOptions,
} from '../../../../../../src/domain/providers/infrastructure/llm/emulation/CanonicalToolExtractionPipeline.js';
import { DialectPackRegistry } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/DialectPackRegistry.js';

/**
 * F8 Etapa 3: behavior lock for the manifest-driven interpreter semantics
 * layered on top of the built-in dialects (whose byte-level behavior is
 * locked by the golden suite): user manifests overriding builtins by id,
 * sections-only structural packs, tier ordering (non-gated structural before
 * gated structural before key-based sugar), priority ordering inside a tier,
 * and legacy key-based packs still reaching extraction through
 * getManifests() with the pack:<id> tag.
 */

const OFFERED = ['get_datetime'] as const;

describe('CanonicalToolExtractionPipeline manifest-driven extraction (F8)', () => {
  const pipeline = new CanonicalToolExtractionPipeline();

  let dir: string;
  let registry: DialectPackRegistry;

  beforeEach(() => {
    DialectPackRegistry.resetForTests();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f8-manifest-'));
    registry = DialectPackRegistry.getInstance({ packsDir: dir, learnedDir: null });
  });

  afterEach(() => {
    DialectPackRegistry.resetForTests();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const writeManifest = (fileName: string, manifest: unknown): void => {
    fs.writeFileSync(path.join(dir, fileName), JSON.stringify(manifest), 'utf8');
  };

  const options = (): ExtractionOptions => ({
    offeredTools: [...OFFERED],
    packRegistry: registry,
  });

  it('lets a user manifest override a builtin by id (override is total)', () => {
    writeManifest('xml.json', {
      id: 'xml',
      trusted: true,
      sections: [
        { open: '<invoke>', close: '</invoke>', mode: 'name-tag-json-args', nameTag: 'fn', argsTag: 'params' },
      ],
    });

    const overridden = pipeline.extract(
      '<invoke><fn>get_datetime</fn><params>{"timezone":"utc"}</params></invoke>',
      options(),
    );
    expect(overridden.hasToolCalls).toBe(true);
    expect(overridden.toolCalls).toHaveLength(1);
    expect(overridden.toolCalls[0]?.name).toBe('get_datetime');
    expect(overridden.toolCalls[0]?.parameters).toEqual({ timezone: 'utc' });
    expect(overridden.dialects).toEqual(['xml']);

    // The old builtin shape no longer matches: the file replaced the builtin manifest by id.
    const legacy = pipeline.extract(
      '<tool_call><name>get_datetime</name><parameters>{"timezone":"utc"}</parameters></tool_call>',
      options(),
    );
    expect(legacy.hasToolCalls).toBe(false);
    expect(legacy.toolCalls).toHaveLength(0);
    expect(legacy.dialects).toEqual([]);
    expect(legacy.droppedByGrounding).toBe(0);
  });

  it('extracts through a sections-only user manifest that stays invisible to getPacks', () => {
    writeManifest('my-structural.json', {
      id: 'my-structural',
      sections: [
        { open: '[[call]]', close: '[[/call]]', mode: 'name-tag-json-args', nameTag: 'tool', argsTag: 'payload' },
      ],
    });
    expect(registry.getPacks()).toHaveLength(0);

    const result = pipeline.extract(
      'Go: [[call]]<tool>get_datetime</tool><payload>{"timezone":"utc"}</payload>[[/call]]',
      options(),
    );
    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]?.name).toBe('get_datetime');
    expect(result.toolCalls[0]?.parameters).toEqual({ timezone: 'utc' });
    expect(result.dialects).toEqual(['my-structural']);
  });

  it('runs a non-gated user manifest before the gated builtins', () => {
    writeManifest('my-scan.json', {
      id: 'my-scan',
      nameKeys: ['ferramenta'],
      argsKeys: ['parametros'],
      sections: [{ mode: 'json-scan' }],
    });

    const result = pipeline.extract(
      'Call {"ferramenta": "get_datetime", "parametros": {"timezone": "utc"}} and also {"tool": "get_datetime", "arguments": {"timezone": "other"}}',
      options(),
    );
    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]?.name).toBe('get_datetime');
    expect(result.toolCalls[0]?.parameters).toEqual({ timezone: 'utc' });
    expect(result.dialects).toEqual(['my-scan']);
    expect(result.dialects).not.toContain('inline-json');
  });

  it('falls back to a gated user manifest only when earlier dialects extract nothing', () => {
    writeManifest('my-gated.json', {
      id: 'my-gated',
      gated: true,
      sections: [
        { open: '<|tool|>', close: '</|tool|>', mode: 'name-tag-json-args', nameTag: 'op', argsTag: 'data' },
      ],
    });

    const canonical = pipeline.extract(
      'Canonical: <tool_call><name>get_datetime</name><parameters>{"timezone":"utc"}</parameters></tool_call> mine: <|tool|><op>get_datetime</op><data>{"timezone":"utc"}</data></|tool|>',
      options(),
    );
    expect(canonical.hasToolCalls).toBe(true);
    expect(canonical.toolCalls).toHaveLength(1);
    expect(canonical.dialects).toEqual(['xml']);
    expect(canonical.dialects).not.toContain('my-gated');

    const fallback = pipeline.extract(
      'Only mine: <|tool|><op>get_datetime</op><data>{"timezone":"utc"}</data></|tool|>',
      options(),
    );
    expect(fallback.hasToolCalls).toBe(true);
    expect(fallback.toolCalls).toHaveLength(1);
    expect(fallback.toolCalls[0]?.name).toBe('get_datetime');
    expect(fallback.toolCalls[0]?.parameters).toEqual({ timezone: 'utc' });
    expect(fallback.dialects).toEqual(['my-gated']);
  });

  it('orders two matching user manifests by priority (higher first)', () => {
    writeManifest('a-low.json', {
      id: 'low-prio',
      priority: 10,
      sections: [{ open: '<<alpha>>', close: '<</alpha>>', mode: 'name-tag-json-args', nameTag: 'n', argsTag: 'p' }],
    });
    writeManifest('b-high.json', {
      id: 'high-prio',
      priority: 20,
      sections: [{ open: '<<beta>>', close: '<</beta>>', mode: 'name-tag-json-args', nameTag: 'n', argsTag: 'p' }],
    });

    const result = pipeline.extract(
      'First <<alpha>><n>get_datetime</n><p>{"timezone":"low"}</p><</alpha>> then <<beta>><n>get_datetime</n><p>{"timezone":"high"}</p><</beta>>',
      options(),
    );
    expect(result.toolCalls).toHaveLength(2);
    expect(result.dialects).toEqual(['high-prio', 'low-prio']);
    expect(result.toolCalls[0]?.parameters).toEqual({ timezone: 'high' });
    expect(result.toolCalls[1]?.parameters).toEqual({ timezone: 'low' });
  });

  it('still extracts legacy key-based sugar packs through getManifests', () => {
    writeManifest('legacy-fn.json', {
      id: 'legacy-fn',
      nameKeys: ['func'],
      argsKeys: ['params'],
      markers: ['"func"'],
    });

    const result = pipeline.extract(
      'sure: {"func": "get_datetime", "params": {"timezone": "utc"}}',
      options(),
    );
    expect(result.hasToolCalls).toBe(true);
    expect(result.dialects).toEqual(['pack:legacy-fn']);
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]?.name).toBe('get_datetime');
    expect(result.toolCalls[0]?.parameters).toEqual({ timezone: 'utc' });
    expect(result.receipts[0]?.dialect).toBe('pack:legacy-fn');
  });
});
