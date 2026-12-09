import { describe, expect, it } from '@jest/globals';
import { normalizeCacheControlMode } from '../../src/ai-gateway/open-sse/utils/cacheControlPolicy.js';
import {
  detectPromptPrefixDivergence,
  isOneShotPromptRequest,
  resolveAutoPromptCacheTtl,
} from '../../src/domain/providers/application/services/UniversalPromptCacheOptimizerService.js';
import { enforceToolSchemaBudget } from '../../src/shared/runtime/agent/tools/ToolExposureProfile.js';
import { computeBrowserSnapshotDiff } from '../../src/domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';
import { evaluateSchedulePreCheck } from '../../src/domain/execution/application/services/scheduler/SchedulerRunExecutor.js';

describe('P1 — Prompt Cache Lifecycle, Tool Budget, Browser Snapshot Diff & Schedule Pre-Check', () => {
  it('normalizes legacy and canonical cache control modes', () => {
    expect(normalizeCacheControlMode('always')).toBe('preserve');
    expect(normalizeCacheControlMode('preserve')).toBe('preserve');
    expect(normalizeCacheControlMode('never')).toBe('disabled');
    expect(normalizeCacheControlMode('disabled')).toBe('disabled');
    expect(normalizeCacheControlMode('auto')).toBe('auto');
  });

  it('resolves auto prompt cache TTL, one-shot skip, and prefix divergence cleanly', () => {
    expect(resolveAutoPromptCacheTtl('cron')).toBe('5m');
    expect(resolveAutoPromptCacheTtl('subagent')).toBe('5m');
    expect(resolveAutoPromptCacheTtl('desktop')).toBe('1h');
    expect(resolveAutoPromptCacheTtl('chat')).toBe('1h');

    expect(isOneShotPromptRequest({ messageCount: 1, hasTools: false })).toBe(true);
    expect(isOneShotPromptRequest({ messageCount: 1, hasTools: true })).toBe(false);
    expect(isOneShotPromptRequest({ messageCount: 3, hasTools: false })).toBe(false);

    const base = {
      model: 'claude-sonnet',
      tools: '["read_file"]',
      system: 'You are Zavorth.',
      messages: ['hello', 'world'],
    };
    expect(detectPromptPrefixDivergence(base, { ...base, messages: ['hello', 'world', 'next'] })).toEqual({
      diverged: false,
      divergedAt: null,
      matchedMessageCount: 2,
    });
    expect(detectPromptPrefixDivergence(base, { ...base, tools: '["read_file","bash"]' })).toEqual({
      diverged: true,
      divergedAt: 'tools',
      matchedMessageCount: 0,
    });
    expect(detectPromptPrefixDivergence(base, { ...base, messages: ['hello', 'edited'] })).toEqual({
      diverged: true,
      divergedAt: 'message:1',
      matchedMessageCount: 1,
    });
  });

  it('enforces tool schema byte budget while keeping pinned tools exposed', () => {
    const tools = [
      { name: 'tool_a', schema: 'x'.repeat(400) },
      { name: 'tool_b', schema: 'x'.repeat(400) },
      { name: 'pinned_critical', schema: 'x'.repeat(400) },
    ];
    const result = enforceToolSchemaBudget(tools, {
      maxBytes: 900,
      pinnedNames: ['pinned_critical'],
    });
    expect(result.exposed.map((t) => t.name)).toContain('pinned_critical');
    expect(result.deferred.length).toBeGreaterThanOrEqual(1);
    expect(result.usedBytes).toBeLessThanOrEqual(900);
  });

  it('computes full and delta browser ARIA snapshots', () => {
    const first = computeBrowserSnapshotDiff(undefined, 'heading "Home"\nbutton "Save"');
    expect(first.isDelta).toBe(false);
    expect(first.changedLines).toBe(2);

    const same = computeBrowserSnapshotDiff('heading "Home"\nbutton "Save"', 'heading "Home"\nbutton "Save"');
    expect(same.isDelta).toBe(true);
    expect(same.changedLines).toBe(0);

    const updated = computeBrowserSnapshotDiff('heading "Home"\nbutton "Save"', 'heading "Home"\nbutton "Saved"');
    expect(updated.isDelta).toBe(true);
    expect(updated.content).toContain('+ button "Saved"');
    expect(updated.content).toContain('- button "Save"');
  });

  it('evaluates optional schedule pre-check commands safely', async () => {
    expect((await evaluateSchedulePreCheck(null)).shouldRun).toBe(true);
    const passed = await evaluateSchedulePreCheck('node -e "console.log(\'work\')"');
    expect(passed.shouldRun).toBe(true);
    const emptySkipped = await evaluateSchedulePreCheck('node -e ""');
    expect(emptySkipped.shouldRun).toBe(false);
    const nonzeroSkipped = await evaluateSchedulePreCheck('node -e "process.exit(1)"');
    expect(nonzeroSkipped.shouldRun).toBe(false);
  });
});
