/**
 * Built-in tool-call dialect manifests.
 *
 * These describe the extraction passes the canonical pipeline has always
 * implemented in code: canonical XML name/parameters blocks, GLM/Hermes
 * arg_key pairs, DeepSeek function blocks, fenced JSON and inline JSON scans.
 * They form the built-in tier of the dialect DSL: user packs from the config
 * directory override them by id, and learned packs sit in between
 * (builtin < learned < config).
 */

import type { ToolDialectManifest } from './DialectPackRegistry.js';

/**
 * Name keys that unambiguously announce a tool invocation and are trusted
 * without grounding; keys in UNTRUSTED_NAME_KEYS collide with ordinary JSON
 * payloads and require grounding against the offered tools.
 */
export const TRUSTED_NAME_KEYS: readonly string[] = ['tool', 'tool_name'];
export const UNTRUSTED_NAME_KEYS: readonly string[] = ['name', 'function', 'function_name', 'action'];
export const ALL_NAME_KEYS: readonly string[] = [...TRUSTED_NAME_KEYS, ...UNTRUSTED_NAME_KEYS];
export const ARGS_KEYS: readonly string[] = ['arguments', 'parameters', 'args', 'input'];

export const BUILT_IN_TOOL_DIALECTS: readonly ToolDialectManifest[] = [
  {
    id: 'xml',
    trusted: true,
    priority: 60,
    gated: false,
    markers: [],
    nameKeys: [],
    argsKeys: [],
    sections: [
      {
        open: '<tool_call>',
        close: '</tool_call>',
        mode: 'name-tag-json-args',
        nameTag: 'name',
        argsTag: 'parameters',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ],
  },
  {
    id: 'xml-arg-key',
    trusted: true,
    priority: 55,
    gated: false,
    markers: [],
    nameKeys: [],
    argsKeys: [],
    sections: [
      {
        open: '<tool_call>',
        close: '</tool_call>',
        mode: 'name-tag-kv-args',
        argKeyTag: 'arg_key',
        argValueTag: 'arg_value',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ],
  },
  {
    // MiniMax dialect: <tool_call><invoke name="tool">...kv...</invoke></tool_call>
    // emitted as text even on native-capable routes; without this pass the
    // markup leaks into the reply and the write/read never executes.
    id: 'minimax-invoke',
    trusted: true,
    priority: 58,
    gated: false,
    markers: [],
    nameKeys: [],
    argsKeys: [],
    sections: [
      {
        open: '<invoke',
        close: '</invoke>',
        mode: 'invoke-attr-kv-args',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ],
  },
  {
    id: 'function-block',
    trusted: true,
    priority: 50,
    gated: false,
    markers: [],
    nameKeys: [],
    argsKeys: [],
    sections: [
      {
        open: '<function>',
        close: '</function>',
        mode: 'function-json-body',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ],
  },
  {
    id: 'fenced-json',
    trusted: true,
    priority: 40,
    gated: true,
    markers: [],
    nameKeys: ALL_NAME_KEYS,
    argsKeys: ARGS_KEYS,
    sections: [
      {
        open: '```json',
        close: '```',
        mode: 'json-scan',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ],
  },
  {
    id: 'inline-json',
    trusted: true,
    priority: 30,
    gated: true,
    markers: [],
    nameKeys: ALL_NAME_KEYS,
    argsKeys: ARGS_KEYS,
    sections: [
      {
        open: '',
        close: '',
        mode: 'json-scan',
        valueCoercion: 'typed',
        allowNesting: true,
      },
    ],
  },
];
