import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AutonomySchedulePlane } from '../../../src/services/AutonomySchedulePlane.js';
import { InterjectionQueue } from '../../../src/runtime/agent/InterjectionQueue.js';
import { translateThinkingBudget } from '../../../src/ai-gateway/open-sse/services/thinkingBudget.js';
import { AnthropicAdapter } from '../../../src/adapters/llm/providers/AnthropicAdapter.js';
import { OpenAICompatibleAdapter } from '../../../src/adapters/llm/providers/OpenAICompatibleAdapter.js';
import { AgentRunSteeringFlows } from '../../../src/runtime/agent/AgentRunSteeringFlows.js';
import { AgentRunSteeringStream } from '../../../src/runtime/agent/AgentRunSteeringStream.js';
import type { UniversalAgentRun } from '../../../src/runtime/agent/UniversalAgentRuntimeTypes.js';

describe('Autonomy Cron Authority, Thinking & Steer Deduplication (F17.4)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cron-test-'));
    InterjectionQueue.clear();
    InterjectionQueue.clearSkipped();
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Cron authority preservation', () => {
    it('preserves nextRunAt and cycle timing when only taskDescription payload changes', () => {
      const plane = new AutonomySchedulePlane({
        storageDir: tempDir,
        now: () => new Date('2026-09-17T08:00:00.000Z'),
      });

      const createRes = plane.createRoutine({
        name: 'Morning Digest',
        schedule: '{"kind":"interval","intervalMs":3600000}',
        scheduleType: 'interval',
        intervalMs: 3600000,
        taskDescription: 'Generate morning briefing',
      });

      expect(createRes.ok).toBe(true);
      const routine = createRes.routine!;
      const originalNextRunAt = routine.nextRunAt;
      expect(originalNextRunAt).toBeTruthy();

      // Mutate only taskDescription (payload change)
      const updateRes = plane.updateRoutine({
        routineId: routine.id,
        taskDescription: 'Generate morning briefing with weather report',
      });

      expect(updateRes.ok).toBe(true);
      expect(updateRes.routine?.taskDescription).toBe('Generate morning briefing with weather report');
      // Cron authority preserved!
      expect(updateRes.routine?.nextRunAt).toBe(originalNextRunAt);

      // Now change schedule timing explicitly
      const updateScheduleRes = plane.updateRoutine({
        routineId: routine.id,
        intervalMs: 7200000,
      });

      expect(updateScheduleRes.ok).toBe(true);
      // Next run is recomputed when schedule changes
      expect(updateScheduleRes.routine?.nextRunAt).not.toBe(originalNextRunAt);
    });
  });

  describe('Thinking preservation across model transitions', () => {
    it('translates effort to budgetTokens and vice-versa bidirectionally', () => {
      const fromEffortHigh = translateThinkingBudget({ mode: 'effort', effort: 'high' });
      expect(fromEffortHigh.budgetTokens).toBe(16384);
      expect(fromEffortHigh.effort).toBe('high');

      const fromBudgetLow = translateThinkingBudget({ mode: 'budget', budgetTokens: 1024 });
      expect(fromBudgetLow.effort).toBe('low');

      const fromBudgetHigh = translateThinkingBudget({ mode: 'budget', budgetTokens: 16000 });
      expect(fromBudgetHigh.effort).toBe('high');
    });

    it('preserves reasoning in AnthropicAdapter when effort is configured', () => {
      const adapter = new AnthropicAdapter({ apiKey: 'test-key' });
      const payload = (adapter as any).buildRequestBody(
        '',
        [{ role: 'user', content: 'Hello' }],
        {
          model: 'claude-3-7-sonnet-20250219',
          thinking: { effort: 'high' },
        },
        false,
      );

      expect(payload.thinking).toEqual({
        type: 'enabled',
        budget_tokens: 16384,
      });
      expect(payload.temperature).toBe(1.0);
    });

    it('preserves reasoning in OpenAICompatibleAdapter when budgetTokens is configured', () => {
      const adapter = new OpenAICompatibleAdapter({ apiKey: 'test-key' });
      const payload = (adapter as any).buildRequestBody(
        [{ role: 'user', content: 'Hello' }],
        {
          model: 'o3-mini',
          thinking: { budgetTokens: 16384 },
        },
        false,
      );

      expect(payload.reasoning_effort).toBe('high');
    });
  });

  describe('Steer deduplication (One response per directed input)', () => {
    it('deduplicates identical steer directives in InterjectionQueue with labeled skip', () => {
      // Operator accidentally issues duplicate steer
      const item1 = InterjectionQueue.enqueue('Refactor database migrations', 'cli');
      const item2 = InterjectionQueue.enqueue('Refactor database migrations', 'cli');

      expect(InterjectionQueue.peekAll().length).toBe(1);
      expect(InterjectionQueue.peekAll()[0].text).toBe('Refactor database migrations');

      // Skip record was created with polite non-blaming label
      const skipped = InterjectionQueue.getSkipped();
      expect(skipped.length).toBe(1);
      expect(skipped[0].reason).toBe('deduplicated');
      expect(skipped[0].politeNotice).toContain('an identical directive is already queued');

      // Formatting produces exactly one response turn message
      const dequeued = InterjectionQueue.dequeueAll();
      const message = InterjectionQueue.formatAsMessage(dequeued);
      expect(message).not.toBeNull();
      expect(message?.content.match(/Refactor database migrations/g)?.length).toBe(1);
    });

    it('deduplicates active steering in AgentRunSteeringFlows', () => {
      const mockService = {
        now: () => new Date('2026-09-17T10:00:00.000Z'),
        idFactory: (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 6)}`,
        steeringStream: new AgentRunSteeringStream(),
      };

      const flows = new AgentRunSteeringFlows(mockService as any);

      const run: UniversalAgentRun = {
        id: 'run-001',
        sessionId: 'session-001',
        agentId: 'agent-001',
        channel: 'cli',
        input: { text: 'Initial user task' },
        status: 'running',
        steering: [],
        events: [],
        approvals: [],
        toolExposure: { tools: [] },
        createdAt: '2026-09-17T10:00:00.000Z',
        updatedAt: '2026-09-17T10:00:00.000Z',
      } as any;

      const steer1 = flows.recordSteering(run, { text: 'Use SQLite instead of Postgres' });
      expect(steer1.status).toBe('accepted');

      // Double steer submitted
      const steer2 = flows.recordSteering(run, { text: 'Use SQLite instead of Postgres' });
      expect(steer2.status).toBe('cancelled');
      expect(steer2.metadata?.deduplicated).toBe(true);
      expect(steer2.cancelReason).toContain('an identical directive is already queued');

      const acceptedEntries = run.steering.filter((s) => s.status === 'accepted');
      expect(acceptedEntries.length).toBe(1);
    });
  });
});
