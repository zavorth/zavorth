import {
  ALL_NAME_KEYS,
  ARGS_KEYS,
  BUILT_IN_TOOL_DIALECTS,
  TRUSTED_NAME_KEYS,
  UNTRUSTED_NAME_KEYS,
} from '../../../../../../src/domain/providers/infrastructure/llm/emulation/BuiltInToolDialects.js';
import { validateToolDialectManifest } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/DialectPackRegistry.js';

const byId = new Map(BUILT_IN_TOOL_DIALECTS.map((manifest) => [manifest.id, manifest]));

describe('BUILT_IN_TOOL_DIALECTS (F8)', () => {
  it('passes the DSL validator for every built-in manifest', () => {
    for (const manifest of BUILT_IN_TOOL_DIALECTS) {
      const result = validateToolDialectManifest(manifest);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.manifest.id).toBe(manifest.id);
        expect(result.manifest.sections).toHaveLength(manifest.sections.length);
        expect(result.manifest.gated).toBe(manifest.gated);
        expect(result.manifest.trusted).toBe(manifest.trusted);
      }
    }
  });

  it('declares the five built-in dialects in priority order', () => {
    expect(BUILT_IN_TOOL_DIALECTS.map((manifest) => manifest.id)).toEqual([
      'xml',
      'xml-arg-key',
      'function-block',
      'fenced-json',
      'inline-json',
    ]);
    expect(BUILT_IN_TOOL_DIALECTS.map((manifest) => manifest.priority)).toEqual([60, 55, 50, 40, 30]);
    expect(BUILT_IN_TOOL_DIALECTS.map((manifest) => manifest.gated)).toEqual([false, false, false, true, true]);
    for (const manifest of BUILT_IN_TOOL_DIALECTS) {
      expect(manifest.trusted).toBe(true);
      expect(manifest.markers).toEqual([]);
    }
  });

  it('encodes the canonical XML pass as name-tag-json-args', () => {
    expect(byId.get('xml')?.sections).toEqual([
      {
        open: '<tool_call>',
        close: '</tool_call>',
        mode: 'name-tag-json-args',
        nameTag: 'name',
        argsTag: 'parameters',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ]);
  });

  it('encodes the GLM/Hermes arg-key pass as name-tag-kv-args', () => {
    expect(byId.get('xml-arg-key')?.sections).toEqual([
      {
        open: '<tool_call>',
        close: '</tool_call>',
        mode: 'name-tag-kv-args',
        argKeyTag: 'arg_key',
        argValueTag: 'arg_value',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ]);
  });

  it('encodes the DeepSeek function pass as function-json-body', () => {
    expect(byId.get('function-block')?.sections).toEqual([
      {
        open: '<function>',
        close: '</function>',
        mode: 'function-json-body',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ]);
  });

  it('encodes the fenced JSON scan with the strict ```json opener', () => {
    const fenced = byId.get('fenced-json');
    expect(fenced?.sections).toEqual([
      {
        open: '```json',
        close: '```',
        mode: 'json-scan',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ]);
  });

  it('encodes the inline JSON scan with empty delimiters', () => {
    const inline = byId.get('inline-json');
    expect(inline?.sections).toEqual([
      {
        open: '',
        close: '',
        mode: 'json-scan',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ]);
  });

  it('shares the JSON name/args key sets with the gated scan dialects', () => {
    for (const id of ['fenced-json', 'inline-json']) {
      const manifest = byId.get(id);
      expect(manifest?.nameKeys).toEqual(ALL_NAME_KEYS);
      expect(manifest?.argsKeys).toEqual(ARGS_KEYS);
    }
  });

  it('keeps the relocated key constants exact', () => {
    expect(TRUSTED_NAME_KEYS).toEqual(['tool', 'tool_name']);
    expect(UNTRUSTED_NAME_KEYS).toEqual(['name', 'function', 'function_name', 'action']);
    expect(ALL_NAME_KEYS).toEqual(['tool', 'tool_name', 'name', 'function', 'function_name', 'action']);
    expect(ARGS_KEYS).toEqual(['arguments', 'parameters', 'args', 'input']);
  });

  it('keeps structural manifests free of JSON key declarations', () => {
    for (const id of ['xml', 'xml-arg-key', 'function-block']) {
      const manifest = byId.get(id);
      expect(manifest?.nameKeys).toEqual([]);
      expect(manifest?.argsKeys).toEqual([]);
    }
  });
});
