import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { loadContextYaml } from '../../src/shared/config/contextGate.js';
import { yamlFirst } from '../../src/shared/config/yamlPrecedence.js';

describe('zavorth.yml context section', () => {
  it('parses summary, cache, trajectory and limit fields', () => {
    const parsed = ZavorthYamlSchema.parse({
      context: {
        conversationSummaryEnabled: false,
        conversationSummaryMaxTurns: 20,
        autoCompactTrajectory: false,
        promptCacheMaxSize: 100,
        semanticCacheTtlMs: 60000,
        maxBodySizeBytes: 5242880,
      },
    });
    expect(parsed.context?.conversationSummaryEnabled).toBe(false);
    expect(parsed.context?.conversationSummaryMaxTurns).toBe(20);
    expect(parsed.context?.autoCompactTrajectory).toBe(false);
    expect(parsed.context?.promptCacheMaxSize).toBe(100);
    expect(parsed.context?.semanticCacheTtlMs).toBe(60000);
    expect(parsed.context?.maxBodySizeBytes).toBe(5242880);
  });

  it('rejects non-positive numbers and non-boolean flags', () => {
    expect(() => ZavorthYamlSchema.parse({ context: { conversationSummaryMaxTurns: 0 } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ context: { autoCompactTrajectory: 'yes' } })).toThrow();
  });
});

describe('context precedence preserves legacy semantics', () => {
  it('keeps the not-false default for summary enabled', () => {
    const enabled = (yaml: boolean | null, env: string | undefined): boolean =>
      yamlFirst(yaml, env, 'ZAVORTH_CONVERSATION_SUMMARY_ENABLED', 'context.conversationSummaryEnabled', (raw) => (raw || 'true').toLowerCase() !== 'false', true);
    expect(enabled(null, undefined)).toBe(true);
    expect(enabled(null, '')).toBe(true);
    expect(enabled(null, '0')).toBe(true);
    expect(enabled(null, 'false')).toBe(false);
    expect(enabled(false, 'true')).toBe(false);
    expect(enabled(true, 'false')).toBe(true);
  });

  it('keeps the !==-zero gate for trajectory compaction', () => {
    const gate = (yaml: boolean | null, env: string | undefined): boolean =>
      yaml ?? (yamlFirst(null, env, 'ZAVORTH_AUTO_COMPACT_TRAJECTORY', 'context.autoCompactTrajectory', (raw) => raw, '') !== '0');
    expect(gate(null, undefined)).toBe(true);
    expect(gate(null, '0')).toBe(false);
    expect(gate(null, '')).toBe(true);
    expect(gate(false, '1')).toBe(false);
    expect(gate(true, '0')).toBe(true);
  });
});

describe('loadContextYaml picks every field (drift guard)', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-context-yaml-'));
    await fs.promises.writeFile(
      path.join(root, 'zavorth.yml'),
      [
        'context:',
        '  conversationSummaryEnabled: false',
        '  conversationSummaryMaxTurns: 20',
        '  conversationSummaryKeepTurns: 10',
        '  conversationSummaryMaxChars: 9000',
        '  autoCompactTrajectory: false',
        '  promptCacheMaxSize: 100',
        '  promptCacheMaxBytes: 4194304',
        '  promptCacheTtlMs: 60000',
        '  semanticCacheMaxSize: 200',
        '  semanticCacheMaxBytes: 8388608',
        '  semanticCacheTtlMs: 60000',
        '  maxBodySizeBytes: 5242880',
        '',
      ].join('\n'),
      'utf8',
    );
  });

  afterEach(async () => {
    try {
      await fs.promises.rm(root, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('loads the full context section from fixture', () => {
    const context = loadContextYaml(root);
    expect(context.conversationSummaryEnabled).toBe(false);
    expect(context.conversationSummaryMaxTurns).toBe(20);
    expect(context.conversationSummaryKeepTurns).toBe(10);
    expect(context.conversationSummaryMaxChars).toBe(9000);
    expect(context.autoCompactTrajectory).toBe(false);
    expect(context.promptCacheMaxSize).toBe(100);
    expect(context.promptCacheMaxBytes).toBe(4194304);
    expect(context.promptCacheTtlMs).toBe(60000);
    expect(context.semanticCacheMaxSize).toBe(200);
    expect(context.semanticCacheMaxBytes).toBe(8388608);
    expect(context.semanticCacheTtlMs).toBe(60000);
    expect(context.maxBodySizeBytes).toBe(5242880);
  });
});
