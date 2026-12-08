import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SessionMemorySnapshotService } from '../../../src/domain/memory/application/services/SessionMemorySnapshotService.ts';
import {
  CompactionCooldownTracker,
  ContextCompactionService,
  type ContextCompactionMessage,
} from '../../../src/application/services/ContextCompactionService.ts';
import { PromptCacheService } from '../../../src/domain/providers/application/services/PromptCacheService.ts';
import { SessionUsageAnchorService } from '../../../src/domain/providers/infrastructure/llm/compression/SessionUsageAnchorService.ts';
import { ToolOutputSpillService } from '../../../src/domain/execution/infrastructure/ToolOutputSpillService.ts';
import { createToolDescribeCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/ToolDescribeToolDescriptor.ts';
import { createToolCallProxyCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/builtin/ToolCallProxyDescriptor.ts';
import type { UnifiedToolSearchEngine } from '../../../src/runtime/agent/tools/UnifiedToolSearchEngine.ts';
import { SessionSearchFts5Tool } from '../../../src/domain/ecosystem/tools/SessionSearchFts5Tool.ts';

describe('Wave 2 Context, Prompt Cache & Token Economy', () => {
  it('freezes MEMORY.md and USER.md across mid-session disk edits until invalidated', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mem-freeze-'));
    try {
      const memPath = path.join(tmpDir, 'MEMORY.md');
      const userPath = path.join(tmpDir, 'USER.md');
      fs.writeFileSync(memPath, 'Initial memory rule', 'utf8');
      fs.writeFileSync(userPath, 'Prefers concise PT-BR replies', 'utf8');

      const svc = new SessionMemorySnapshotService();
      const first = svc.getOrFreeze('sess-1', { memoryFilePath: memPath, userFilePath: userPath });
      expect(first.fromCache).toBe(false);
      expect(first.memoryContent).toBe('Initial memory rule');

      // Mutate disk mid-session
      fs.writeFileSync(memPath, 'Updated memory rule mid-session', 'utf8');
      const second = svc.getOrFreeze('sess-1', { memoryFilePath: memPath, userFilePath: userPath });
      expect(second.fromCache).toBe(true);
      expect(second.digest).toBe(first.digest);
      expect(second.memoryContent).toBe('Initial memory rule');

      svc.invalidateSession('sess-1');
      const third = svc.getOrFreeze('sess-1', { memoryFilePath: memPath, userFilePath: userPath });
      expect(third.fromCache).toBe(false);
      expect(third.memoryContent).toBe('Updated memory rule mid-session');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('micro-compacts oldest assistant+tool exchange while preserving all user messages verbatim', () => {
    const service = new ContextCompactionService();
    const messages: ContextCompactionMessage[] = [
      { role: 'user', content: 'First critical user directive' },
      { role: 'assistant', content: 'Inspecting project files now.' },
      { role: 'tool', toolName: 'read_file', content: 'Read 500 lines from src/index.ts' },
      { role: 'user', content: 'Second user directive' },
      { role: 'assistant', content: 'Applying fix.' },
      { role: 'user', content: 'Recent question 1' },
      { role: 'assistant', content: 'Recent answer 1' },
      { role: 'user', content: 'Recent question 2' },
      { role: 'assistant', content: 'Recent answer 2' },
    ];

    const res = service.microCompactRollingExchange(messages, { keepRecentMessages: 4 });
    expect(res.absorbedCount).toBe(2);
    const userMessages = res.messages.filter((m) => m.role === 'user').map((m) => m.content);
    expect(userMessages).toEqual([
      'First critical user directive',
      'Second user directive',
      'Recent question 1',
      'Recent question 2',
    ]);
    expect(res.messages.some((m) => m.content.startsWith('[ROLLING MICRO-SUMMARY]'))).toBe(true);
  });

  it('escalates compaction failure cooldowns (60s -> 300s -> 900s) and triggers deterministic fallback', () => {
    const tracker = new CompactionCooldownTracker();
    const t0 = 1_000_000;
    const fail1 = tracker.recordFailure('s1', t0);
    expect(fail1.retryAfterMs).toBe(60_000);
    expect(fail1.useDeterministicFallback).toBe(false);

    const fail2 = tracker.recordFailure('s1', t0 + 60_000);
    expect(fail2.retryAfterMs).toBe(300_000);
    expect(fail2.useDeterministicFallback).toBe(true);

    const fail3 = tracker.recordFailure('s1', t0 + 360_000);
    expect(fail3.retryAfterMs).toBe(900_000);

    tracker.recordSuccess('s1');
    expect(tracker.check('s1', t0 + 360_001).allowed).toBe(true);
  });

  it('offloads older base64 images from tool outputs to disk while keeping recent ones inline', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-img-offload-'));
    try {
      const fakePng = `data:image/png;base64,${'A'.repeat(400)}`;
      const fakePng2 = `data:image/png;base64,${'B'.repeat(400)}`;
      const service = new ContextCompactionService();
      const res = service.offloadOldToolImages(
        [
          { role: 'tool', toolName: 'screenshot', content: `Old shot: ${fakePng}` },
          { role: 'tool', toolName: 'screenshot', content: `New shot: ${fakePng2}` },
        ],
        { keepRecentImages: 1, offloadDir: tmpDir },
      );

      expect(res.offloadedImages).toBe(1);
      expect(res.offloadPaths.length).toBe(1);
      expect(fs.existsSync(res.offloadPaths[0]!)).toBe(true);
      expect(res.messages[0]!.content).toContain('[Offloaded image (png');
      expect(res.messages[1]!.content).toContain(fakePng2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('detects cache-expiry pre-compaction window in PromptCacheService', () => {
    const cache = new PromptCacheService({ defaultTtlMs: 60_000 });
    cache.setCachedPrompt('session:1', 'system prompt text');
    const now = Date.now();
    expect(cache.shouldPreCompactBeforeCacheExpiry('session:1', now + 10_000, 15_000)).toBe(false);
    expect(cache.shouldPreCompactBeforeCacheExpiry('session:1', now + 50_000, 15_000)).toBe(true);
  });

  it('anchors context tokens to provider prompt_tokens and learns per-image token cost', () => {
    const svc = new SessionUsageAnchorService();
    const msgs = [
      { role: 'user', content: 'Hello world' },
      { role: 'assistant', content: 'Hi there!' },
    ];
    expect(svc.shouldDeferPreflightToRealUsage('s-anchor')).toBe(true);
    svc.recordProviderUsage({
      sessionId: 's-anchor',
      messages: msgs,
      promptTokens: 500,
      completionTokens: 40,
    });
    expect(svc.shouldDeferPreflightToRealUsage('s-anchor')).toBe(false);

    const est = svc.estimateAnchoredContextTokens('s-anchor', [
      ...msgs,
      { role: 'user', content: 'Short follow up' },
    ]);
    expect(est.anchored).toBe(true);
    expect(est.tokens).toBeGreaterThan(540);

    const learned = svc.learnImageTokenCost({
      modelKey: 'minimax-m3.1-flash@nvidia',
      actualPromptTokens: 2500,
      estimatedTextTokens: 500,
      imageCount: 2,
    });
    expect(learned?.tokensPerImage).toBe(1000);
    expect(svc.getLearnedImageTokenCost('minimax-m3.1-flash@nvidia')).toBe(1000);
  });

  it('spills oversized tool outputs to disk with SpillRef head and tail', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-spill-'));
    try {
      const spill = new ToolOutputSpillService({ spillDir: tmpDir, maxInlineTokens: 150 });
      const hugeOutput = 'HEADER_LINE\n' + 'x'.repeat(8000) + '\nFOOTER_LINE';
      const ref = spill.spillIfOversized('grep_search', hugeOutput);
      expect(ref.spilled).toBe(true);
      expect(ref.spillFilePath && fs.existsSync(ref.spillFilePath)).toBe(true);
      expect(ref.inlineContent).toContain('HEADER_LINE');
      expect(ref.inlineContent).toContain('FOOTER_LINE');
      expect(ref.inlineContent).toContain('SpillRef');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports Progressive Tool Disclosure via tool_describe and tool_call', async () => {
    const catalog = [
      {
        id: 'mcp.demo.echo',
        name: 'demo_echo',
        description: 'Echoes a message back',
        group: 'general',
        risk: 'read_only',
        requiresApproval: false,
        score: 1,
        reason: 'exact',
        parameters: {
          type: 'object',
          required: ['text'],
          properties: { text: { type: 'string' } },
        },
      },
    ];
    const engine = {
      search: (q: string) =>
        catalog.filter(
          (item) =>
            item.name.toLowerCase().includes(q.toLowerCase()) ||
            item.id.toLowerCase().includes(q.toLowerCase()),
        ),
    } as unknown as UnifiedToolSearchEngine;

    const describeCmd = createToolDescribeCommandDescriptor(engine);
    const descRes = await describeCmd.execute({ toolName: 'demo_echo' }, {} as never);
    expect(descRes.success).toBe(true);
    expect(descRes.data?.found[0]?.name).toBe('demo_echo');

    const callCmd = createToolCallProxyCommandDescriptor(engine, async (name, args) => ({
      called: name,
      echoed: args.text,
    }));
    const badRes = await callCmd.execute({ toolName: 'demo_echo', arguments: {} }, {} as never);
    expect(badRes.success).toBe(false);

    const goodRes = await callCmd.execute(
      { toolName: 'demo_echo', arguments: { text: 'hello' } },
      {} as never,
    );
    expect(goodRes.success).toBe(true);
    expect(goodRes.data?.result).toEqual({ called: 'demo_echo', echoed: 'hello' });
  });

  it('demotes cron sessions, hides subagent noise, deduplicates lineages, and caps tool rows in SessionSearchFts5Tool', async () => {
    const tool = new SessionSearchFts5Tool();
    tool.indexEntry({
      id: '1',
      sessionId: 'cron-1',
      source: 'cron',
      role: 'assistant',
      content: 'deploy pipeline deploy status deploy report',
      timestamp: '2026-12-05T10:00:00Z',
    });
    tool.indexEntry({
      id: '2',
      sessionId: 'sub-1',
      source: 'subagent',
      role: 'assistant',
      content: 'deploy hidden subagent',
      timestamp: '2026-12-05T10:01:00Z',
    });
    tool.indexEntry({
      id: '3',
      sessionId: 'user-1',
      lineageId: 'lin-A',
      source: 'interactive',
      role: 'user',
      content: 'deploy discussion',
      timestamp: '2026-12-05T10:02:00Z',
    });
    tool.indexEntry({
      id: '4',
      sessionId: 'user-1-compacted',
      lineageId: 'lin-A',
      source: 'interactive',
      role: 'tool',
      content: `deploy ${'Z'.repeat(500)}`,
      timestamp: '2026-12-05T10:03:00Z',
    });

    const raw = await tool.execute({ mode: 'discover', query: 'deploy' });
    expect(raw).toContain('Results: 2');
    expect(raw).not.toContain('hidden subagent');
    expect(raw.indexOf('deploy discussion')).toBeGreaterThan(-1);
    expect(raw.indexOf('deploy pipeline')).toBeGreaterThan(-1);
    expect(raw.indexOf('deploy discussion')).toBeLessThan(raw.indexOf('deploy pipeline'));
  });
});
