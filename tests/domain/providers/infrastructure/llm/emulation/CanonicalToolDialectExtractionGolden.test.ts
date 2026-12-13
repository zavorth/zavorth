import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CanonicalToolExtractionPipeline,
  type EmulatedToolParsingResult,
  type ExtractionOptions,
} from '../../../../../../src/domain/providers/infrastructure/llm/emulation/CanonicalToolExtractionPipeline.js';
import { DialectPackRegistry } from '../../../../../../src/domain/providers/infrastructure/llm/emulation/DialectPackRegistry.js';
import type { ToolDefinition } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

/**
 * Behavior lock for the canonical extraction pipeline BEFORE the
 * dialect-DSL refactor. Every dialect pass, grounding decision, receipt flag,
 * clean-text removal and pack interaction is snapshotted here. The refactor
 * (manifest-driven interpreter) must keep these snapshots byte-identical.
 *
 * Call ids embed Date.now(); they are normalized to a stable index so the
 * snapshots are deterministic across runs.
 */

const OFFERED = ['read_file', 'get_datetime', 'workspace.read'] as const;

const READ_FILE_SCHEMA: ToolDefinition['parameters'] = {
  type: 'object',
  properties: {
    path: { type: 'string' },
    limit: { type: 'number' },
    recursive: { type: 'boolean' },
  },
  required: ['path'],
};

function toolSchemas(): ReadonlyMap<string, ToolDefinition['parameters']> {
  return new Map([['read_file', READ_FILE_SCHEMA]]);
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-f8-golden-'));
const emptyDir = path.join(tmpRoot, 'empty');
const packDir = path.join(tmpRoot, 'packs');
fs.mkdirSync(emptyDir, { recursive: true });
fs.mkdirSync(packDir, { recursive: true });
fs.writeFileSync(
  path.join(packDir, 'f8-golden.json'),
  JSON.stringify({ id: 'f8-golden', nameKeys: ['fn'], argsKeys: ['params'], markers: ['"fn"'], trusted: false }),
);
fs.writeFileSync(
  path.join(packDir, 'f8-marker.json'),
  JSON.stringify({ id: 'f8-marker', nameKeys: ['gizmo'], argsKeys: ['params'], markers: ['GIZMO_MODE'], trusted: false }),
);

let emptyRegistry: DialectPackRegistry;
let packRegistry: DialectPackRegistry;

beforeAll(() => {
  DialectPackRegistry.resetForTests();
  emptyRegistry = DialectPackRegistry.getInstance({ packsDir: emptyDir, learnedDir: null });
  DialectPackRegistry.resetForTests();
  packRegistry = DialectPackRegistry.getInstance({ packsDir: packDir, learnedDir: null });
});

afterAll(() => {
  DialectPackRegistry.resetForTests();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function baseOptions(): ExtractionOptions {
  return { offeredTools: [...OFFERED], packRegistry: emptyRegistry };
}

function withSchemas(): ExtractionOptions {
  return { ...baseOptions(), offeredToolSchemas: toolSchemas() };
}

function packOptions(): ExtractionOptions {
  return { offeredTools: [...OFFERED], packRegistry };
}

type GoldenCase = {
  name: string;
  text: string;
  options?: () => ExtractionOptions;
};

const CASES: GoldenCase[] = [
  // --- Canonical XML pass -------------------------------------------------
  {
    name: 'xml canonical single call',
    text: 'Reading now. <tool_call><name>read_file</name><parameters>{"path":"a.txt"}</parameters></tool_call>',
    options: baseOptions,
  },
  {
    name: 'xml canonical multiple blocks with trailing text',
    text: 'Two steps: <tool_call><name>read_file</name><parameters>{"path":"a.txt"}</parameters></tool_call> then <tool_call><name>get_datetime</name><parameters>{"timezone":"utc"}</parameters></tool_call> done.',
    options: baseOptions,
  },
  {
    name: 'xml canonical near-miss name repaired to offered casing',
    text: 'Sure. <tool_call><name>read_fil</name><parameters>{"path":"b.txt"}</parameters></tool_call>',
    options: baseOptions,
  },
  {
    name: 'xml canonical unknown name dropped with candidate snippet',
    text: 'Trying. <tool_call><name>ghost_tool</name><parameters>{"x":1}</parameters></tool_call>',
    options: baseOptions,
  },
  {
    name: 'xml canonical empty name tag ignored',
    text: 'Hmm <tool_call><name></name><parameters>{"path":"x"}</parameters></tool_call>',
    options: baseOptions,
  },
  {
    name: 'xml canonical unterminated block ignored',
    text: 'Broken <tool_call><name>read_file</name><parameters>{"path":',
    options: baseOptions,
  },
  {
    name: 'xml canonical malformed parameters fall back to empty object',
    text: 'Bad args <tool_call><name>read_file</name><parameters>{path: a.txt}</parameters></tool_call>',
    options: baseOptions,
  },

  // --- GLM/Hermes arg-key pass --------------------------------------------
  {
    name: 'arg-key pass captures name and typed values',
    text: '<tool_call>get_datetime<arg_key>timezone</arg_key><arg_value>utc</arg_value><arg_key>limit</arg_key><arg_value>10</arg_value></tool_call>',
    options: baseOptions,
  },
  {
    name: 'arg-key pass keeps non-primitive text as string and parses primitives',
    text: '<tool_call>read_file<arg_key>path</arg_key><arg_value>Celcoin API Pix</arg_value><arg_key>recursive</arg_key><arg_value>true</arg_value><arg_key>flag</arg_key><arg_value>null</arg_value><arg_key>ratio</arg_key><arg_value>-2.5</arg_value></tool_call>',
    options: baseOptions,
  },
  {
    name: 'arg-key pass drops unknown tool names',
    text: '<tool_call>phantom_tool<arg_key>a</arg_key><arg_value>1</arg_value></tool_call>',
    options: baseOptions,
  },
  {
    name: 'arg-key pass ignores names that fail the identifier pattern',
    text: '<tool_call>bad-name!<arg_key>a</arg_key><arg_value>1</arg_value></tool_call>',
    options: baseOptions,
  },

  // --- DeepSeek function-block pass ----------------------------------------
  {
    name: 'function-block captures deepseek style call',
    text: 'Running <function>read_file</function>({"path": "c.txt"}) now.',
    options: baseOptions,
  },
  {
    name: 'function-block repairs near-miss name',
    text: '<function>read_fil</function>({"path": "d.txt"})',
    options: baseOptions,
  },
  {
    name: 'function-block with unparseable json keeps call with unparsed flag',
    text: '<function>get_datetime</function>({oops})',
    options: baseOptions,
  },
  {
    name: 'function-block plus inline json: blocks win before gated passes',
    text: 'First <function>read_file</function>({"path": "e.txt"}) and also {"tool": "get_datetime", "arguments": {}}',
    options: baseOptions,
  },

  // --- Fenced JSON pass ----------------------------------------------------
  {
    name: 'fenced json captures trusted tool key block',
    text: 'Result:\n```json\n{"tool": "get_datetime", "arguments": {"timezone": "utc"}}\n```',
    options: baseOptions,
  },
  {
    name: 'fenced json captures untrusted name key with arguments key',
    text: '```json\n{"name": "workspace.read", "parameters": {"path": "f.txt"}}\n```',
    options: baseOptions,
  },
  {
    name: 'fenced json with trailing comma relies on repair',
    text: '```json\n{"tool": "get_datetime", "arguments": {"timezone": "utc",},}\n```',
    options: baseOptions,
  },
  {
    name: 'fenced json unknown name drops once per scanning pass',
    text: '```json\n{"tool": "ghost_tool", "arguments": {"x": 1}}\n```',
    options: baseOptions,
  },

  // --- Inline JSON pass ----------------------------------------------------
  {
    name: 'inline json mid-sentence capture',
    text: 'Sure thing! {"tool": "get_datetime", "arguments": {}} here you go.',
    options: baseOptions,
  },
  {
    name: 'inline json untrusted function key with input args',
    text: 'Use {"function": "read_file", "input": {"path": "g.txt"}} to read it.',
    options: baseOptions,
  },
  {
    name: 'inline json with braces inside strings stays balanced',
    text: '{"tool": "read_file", "arguments": {"path": "we{ird}.txt"}}',
    options: baseOptions,
  },
  {
    name: 'inline json near-miss name repaired',
    text: '{"tool": "get_datetime2", "arguments": {}}',
    options: baseOptions,
  },

  // --- Dialect packs -------------------------------------------------------
  {
    name: 'pack captures custom key set when marker present',
    text: 'Payload: {"fn": "read_file", "params": {"path": "h.txt"}}',
    options: packOptions,
  },
  {
    name: 'pack case uses custom name key without colliding with inline pass',
    text: 'Payload: {"fn": "get_datetime", "params": {"timezone": "utc"}}',
    options: packOptions,
  },
  {
    name: 'untrusted pack without grounding is ignored',
    text: 'Payload: {"fn": "read_file", "params": {}}',
    options: () => ({ packRegistry }),
  },
  {
    name: 'pack marker mismatch skips the pack entirely',
    text: 'Payload: {"gizmo": "read_file", "params": {"path": "i.txt"}}',
    options: packOptions,
  },
  {
    name: 'pack with marker present captures second pack',
    text: 'GIZMO_MODE {"gizmo": "get_datetime", "params": {}}',
    options: packOptions,
  },

  // --- Coercion and receipts ----------------------------------------------
  {
    name: 'schema coercion rewrites primitive types and records receipt',
    text: '<tool_call><name>read_file</name><parameters>{"path":123,"limit":"5","recursive":"true","extra":"x"}</parameters></tool_call>',
    options: withSchemas,
  },
  {
    name: 'schema violation is recorded while the call is kept',
    text: '<tool_call><name>read_file</name><parameters>{"limit":3}</parameters></tool_call>',
    options: withSchemas,
  },

  // --- Empty and no-call inputs -------------------------------------------
  {
    name: 'plain text without calls returns empty shaped result',
    text: 'Just a normal answer, nothing to execute here.',
    options: baseOptions,
  },
  {
    name: 'empty string returns the canonical empty result',
    text: '   ',
    options: baseOptions,
  },
];

function normalize(result: EmulatedToolParsingResult): unknown {
  const stableId = (id: string, index: number): string =>
    (/^call-emulated-\d+-\d+$/.test(id) ? `call-emulated-#${index}` : id);
  return {
    hasToolCalls: result.hasToolCalls,
    dialects: result.dialects,
    droppedByGrounding: result.droppedByGrounding,
    droppedCandidates: result.droppedCandidates ?? [],
    cleanConversationalText: result.cleanConversationalText,
    toolCalls: result.toolCalls.map((call, index) => ({
      id: stableId(call.id, index),
      name: call.name,
      parameters: call.parameters,
      rawInvocationSnippet: call.rawInvocationSnippet,
    })),
    receipts: result.receipts.map((receipt, index) => ({
      id: stableId(receipt.id, index),
      name: receipt.name,
      dialect: receipt.dialect,
      coercedFields: receipt.coercedFields,
      schemaViolations: receipt.schemaViolations,
      jsonRepaired: receipt.jsonRepaired,
      nameRepaired: receipt.nameRepaired,
      argumentsUnparsed: receipt.argumentsUnparsed,
    })),
  };
}

describe('CanonicalToolExtractionPipeline dialect goldens (F8 behavior lock)', () => {
  const pipeline = new CanonicalToolExtractionPipeline();

  it.each(CASES)('$name', (entry) => {
    const options = entry.options ? entry.options() : undefined;
    const result = pipeline.extract(entry.text, options);
    expect(normalize(result)).toMatchSnapshot();
  });
});

describe('CanonicalToolExtractionPipeline MiniMax invoke dialect', () => {
  const pipeline = new CanonicalToolExtractionPipeline();
  const offered = ['read_file', 'workspace.write', 'workspace.read'];

  it('extracts MiniMax <invoke> calls polluted by minimax special-token markers', () => {
    const text = ']<]minimax[>[<tool_call>\n]<]minimax[>[<invoke name="read_file">]<]minimax[>[<filePath>./contracts/c3.json]<]minimax[>[</filePath>]<]minimax[>[</invoke>\n]<]minimax[>[</tool_call>';
    const result = pipeline.extract(text, { offeredTools: offered, packRegistry: emptyRegistry });
    expect(result.hasToolCalls).toBe(true);
    expect(result.toolCalls[0]?.name).toBe('read_file');
    expect(result.toolCalls[0]?.parameters).toEqual({ filePath: './contracts/c3.json' });
    expect(result.cleanConversationalText).not.toContain('minimax');
    expect(result.cleanConversationalText).not.toContain('<invoke');
  });

  it('repairs wire names and malformed invoke names to canonical offered tools', () => {
    const wire = pipeline.extract(
      '<tool_call><invoke name="workspace__write"><filepath>output/expired_contracts.json</filepath><content>{"expiredIds":["C-101","C-103"],"totalValue":2000}</content></invoke></tool_call>',
      { offeredTools: offered, packRegistry: emptyRegistry },
    );
    expect(wire.toolCalls[0]?.name).toBe('workspace.write');

    const malformed = pipeline.extract(
      '<tool_call><invoke name="workspace.write</name><parameters>{"filepath":"output/x.json","content":"{}"}</parameters></invoke></tool_call>',
      { offeredTools: offered, packRegistry: emptyRegistry },
    );
    expect(malformed.hasToolCalls).toBe(true);
    expect(malformed.toolCalls[0]?.name).toBe('workspace.write');
  });
});
