/**
 * Real token measurement for the unified token economy pipeline
 * (ZavorthTokenEconomyPipeline): tool-execution output filtering and
 * history compaction — the two dimensions of the −70% acceptance claim
 * (Seção 9 do ZAVORTH-ESTADO-E-TODO.md).
 *
 * Usage:
 *   npx tsx scripts/measure-context-pipeline-tokens.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { ZavorthTokenEconomyPipeline } from '../src/application/tokens/ZavorthTokenEconomyPipeline.js';
import { countMessagesTokens, countTokens } from '../src/utils/tokenCounter.js';
import type { ChatMessage } from '../src/domain/providers/domain/ports/ILanguageModelProvider.ts.js';

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, 'utf8');
  for (const line of text.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function buildToolOutputs(): Array<{ name: string; text: string }> {
  const sourceFile = [
    '// Module under inspection — verbose header comments and blank lines.',
    '',
    ...Array.from({ length: 160 }, (_, i) => [
      `export function handler_${i}(input: string): string {`,
      `  // handle step ${i} of the pipeline`,
      `  return input.trim();`,
      `}`,
      '',
    ].join('\n')),
  ].join('\n');

  const testOutput = [
    Array.from({ length: 220 }, (_, i) => `  ✓ suite case ${i} (${10 + i}ms)`).join('\n'),
    '',
    'Test Suites: 42 passed, 42',
    'Tests:       1873 passed, 1873',
  ].join('\n');

  const lockfile = JSON.stringify({
    dependencies: Object.fromEntries(
      Array.from({ length: 120 }, (_, i) => [
        `pkg_${i}`,
        {
          version: '1.2.3',
          resolved: 'https://registry.npmjs.org/pkg-_/-pkg-1.2.3.tgz',
          integrity: 'sha512-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa==',
        },
      ]),
    ),
  }, null, 2);

  const logDump = Array.from(
    { length: 3_000 },
    (_, i) => `2026-10-01T10:00:${String(i % 60).padStart(2, '0')}Z level=info worker=${i % 8} event=step seq=${i} detail=builtins scan chunk processed`,
  ).join('\n');

  const markdownDoc = Array.from({ length: 140 }, (_, i) => [
    `## Section ${i}`,
    '',
    'Repeated explanatory filler prose describing the section, its subsections and related operational notes for readers.',
    '',
  ].join('\n')).join('\n');

  return [
    { name: 'source-file', text: sourceFile },
    { name: 'test-output', text: testOutput },
    { name: 'lockfile-json', text: lockfile },
    { name: 'log-dump', text: logDump },
    { name: 'markdown-doc', text: markdownDoc },
  ];
}

function buildBulkyHistory(): ChatMessage[] {
  const history: ChatMessage[] = [
    {
      role: 'system',
      content: [
        'You are Zavorth, a local-first governed runtime for AI agents.',
        'Stable policy block used as prompt-cache prefix.',
        'Use tools when they improve correctness. Never invent receipts.',
      ].join('\n'),
    },
  ];
  for (let i = 0; i < 10; i += 1) {
    history.push({ role: 'user', content: `Step ${i}: inspect file module_${i}.ts` });
    history.push({ role: 'assistant', content: `I will read module_${i}.ts` });
    history.push({
      role: 'tool',
      toolName: 'read_file',
      content: JSON.stringify({
        path: `src/module_${i}.ts`,
        lines: Array.from({ length: 80 }, (_, line) => `line ${line} content ${'z'.repeat(40)}`),
      }),
    });
  }
  history.push({
    role: 'user',
    content: 'Continue the inspection and summarize findings so far.',
  });
  return history;
}

function toCountable(messages: ChatMessage[]): Array<{ role: string; content: string; toolName: string | null }> {
  return messages.map((message) => ({
    role: String(message.role),
    content: String(message.content || ''),
    toolName: message.toolName || null,
  }));
}

async function maybeGeminiSmoke(promptTokens: number): Promise<void> {
  const key = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  if (!key) {
    console.log('Gemini live check: skipped (no GEMINI_API_KEY / GOOGLE_API_KEY)');
    return;
  }
  const model = String(process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: ok' }] }],
    generationConfig: { maxOutputTokens: 8, temperature: 0 },
  };
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await response.json() as {
      error?: { message?: string };
      usageMetadata?: { promptTokenCount?: number; totalTokenCount?: number };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    if (!response.ok) {
      console.log(`Gemini live check: HTTP ${response.status} (${String(data.error?.message || 'error').slice(0, 120)})`);
      return;
    }
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    console.log('Gemini live check: ok');
    console.log(`  model=${model}`);
    console.log(`  promptTokenCount=${data.usageMetadata?.promptTokenCount ?? 'n/a'}`);
    console.log(`  local_prompt_estimate=${promptTokens}`);
    console.log(`  reply=${JSON.stringify(String(text).slice(0, 40))}`);
  } catch (error) {
    console.log(`Gemini live check: failed (${error instanceof Error ? error.message : String(error)})`);
  }
}

async function main(): Promise<void> {
  loadEnvFile(path.join(process.cwd(), '.env'));
  const pipeline = new ZavorthTokenEconomyPipeline();

  console.log('=== Zavorth token economy measurement (Seção 9: −70% claim) ===');

  // Dimension 1 — tool-execution outputs (filterToolOutput).
  const cases = buildToolOutputs();
  let toolsOriginal = 0;
  let toolsFiltered = 0;
  for (const testCase of cases) {
    const before = countTokens(testCase.text);
    const result = pipeline.filterToolOutput(testCase.text);
    const after = countTokens(result.text);
    toolsOriginal += before;
    toolsFiltered += after;
    console.log(
      `tools.${testCase.name}: before≈${before} after≈${after} saved≈${Math.max(0, before - after)} (${before > 0 ? Math.round((1 - after / before) * 100) : 0}%)`,
    );
  }
  const toolsPct = toolsOriginal > 0 ? Math.round((1 - toolsFiltered / toolsOriginal) * 100) : 0;
  console.log(`tools.aggregate: before≈${toolsOriginal} after≈${toolsFiltered} saved≈${Math.max(0, toolsOriginal - toolsFiltered)} (${toolsPct}%)`);

  // Dimension 2 — history compaction (compactTurnMessages).
  const history = buildBulkyHistory();
  const historyBefore = countMessagesTokens(toCountable(history));
  const usableContextTokens = 6_000;
  const compaction = pipeline.compactTurnMessages(history, usableContextTokens * 4, {
    preservedRecentTurns: 2,
  });
  const historyAfter = countMessagesTokens(toCountable(history));
  const historyPct = historyBefore > 0 ? Math.round((1 - historyAfter / historyBefore) * 100) : 0;
  console.log(
    `history: before≈${historyBefore} after≈${historyAfter} saved≈${Math.max(0, historyBefore - historyAfter)} (${historyPct}%) mode=compactTurnMessages triggered=${compaction.compacted} clearedToolOutputs=${compaction.clearedToolOutputs} compactedOlderMessages=${compaction.compactedOlderMessages} anchorPreserved=${compaction.anchorPreserved}`,
  );

  const metrics = pipeline.getMetrics();
  console.log(`pipeline.metrics=${JSON.stringify(metrics)}`);

  // Acceptance verdicts (Seção 9 — "mais de 70% em execuções de ferramentas e compacções de histórico").
  console.log(`claim.tools.70pct=${toolsPct >= 70 ? 'PASS' : 'FAIL'} (${toolsPct}%)`);
  console.log(`claim.history.70pct=${historyPct >= 70 ? 'PASS' : 'FAIL'} (${historyPct}%)`);
  console.log(
    `claim.composite.70pct=${toolsPct >= 70 && historyPct >= 70 ? 'PASS' : 'FAIL'} (tools=${toolsPct}%, history=${historyPct}%)`,
  );

  const systemText = String(history.find((message) => message.role === 'system')?.content || '');
  await maybeGeminiSmoke(countTokens(systemText.slice(0, 2_000)));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
