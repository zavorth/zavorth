import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SchedulerService } from '../../../src/domain/execution/application/services/SchedulerService.js';
import { InterjectionQueue } from '../../../src/domain/execution/infrastructure/agent/InterjectionQueue.js';
import { translateThinkingBudget } from '../../../src/ai-gateway/open-sse/services/thinkingBudget.js';
import { AnthropicAdapter } from '../../../src/domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import { OpenAICompatibleAdapter } from '../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import type { AdapterConfig } from '../../../src/domain/providers/infrastructure/protocols/ProtocolAdapter.js';
import type {
  ChatMessage,
  ProviderChatOptions,
  ToolDefinition,
} from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';
import { AgentRunSteeringFlows } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunSteeringFlows.js';
import { AgentRunSteeringStream } from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunSteeringStream';;
import type { UniversalAgentRun } from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type { ScheduledTask } from '../../../src/shared/infrastructure/storage/SchedulerRepository.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/** Protocol request body built by the provider adapters. */
type ProviderRequestBody = Record<string, unknown>;

/** Typed access to the adapter request builders (private by design). */
type RequestBodyBuilder = (
  config: AdapterConfig,
  messages: ChatMessage[],
  tools: ToolDefinition[] | undefined,
  options: ProviderChatOptions | undefined,
  stream: boolean,
) => ProviderRequestBody;

const ANTHROPIC_CONFIG: AdapterConfig = {
  providerId: 'anthropic',
  protocol: 'claude_native',
  baseUrl: 'https://api.anthropic.com',
  apiKey: 'test-key',
  defaultModel: 'claude-sonnet-4-5',
};

const OPENAI_COMPATIBLE_CONFIG: AdapterConfig = {
  providerId: 'openai-compatible',
  protocol: 'openai_compatible',
  baseUrl: 'https://api.openai.com',
  apiKey: 'test-key',
  defaultModel: 'gpt-5.1',
};

function buildAnthropicRequestBody(options: ProviderChatOptions): ProviderRequestBody {
  const adapter = new AnthropicAdapter();
  const builder = (adapter as unknown as { buildRequestBody: RequestBodyBuilder }).buildRequestBody;
  return builder.call(
    adapter,
    ANTHROPIC_CONFIG,
    [{ role: 'user', content: 'Hello' }],
    undefined,
    options,
    false,
  );
}

function buildOpenAiRequestBody(options: ProviderChatOptions): ProviderRequestBody {
  const adapter = new OpenAICompatibleAdapter();
  const builder = (adapter as unknown as { buildRequestBody: RequestBodyBuilder }).buildRequestBody;
  return builder.call(
    adapter,
    OPENAI_COMPATIBLE_CONFIG,
    [{ role: 'user', content: 'Hello' }],
    undefined,
    options,
    false,
  );
}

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
    it('preserves next_run when only the prompt changes; recomputes when the schedule changes', async () => {
      // The engine owns the schedule authority: a prompt edit is a payload
      // change and must not drift the next run; a schedule edit re-resolves it.
      let stored: ScheduledTask | null = null;
      const repo = asPartial({
        getTask: jest.fn(() => stored),
        listTasks: jest.fn(() => (stored ? [stored] : [])),
        listActiveTasks: jest.fn(() => (stored ? [stored] : [])),
        createTask: jest.fn((task: ScheduledTask) => {
          stored = task;
        }),
        updateTaskDetails: jest.fn((_id: string, input: Record<string, unknown>) => {
          if (!stored) return;
          stored = {
            ...stored,
            ...(input.command ? { command: String(input.command) } : {}),
            ...(input.schedule ? { schedule: String(input.schedule) } : {}),
            ...(input.nextRun ? { next_run: String(input.nextRun) } : {}),
          } as ScheduledTask;
        }),
        updateLastRun: jest.fn(),
        updateStatus: jest.fn(),
        deleteTask: jest.fn(),
      });
      const service = new SchedulerService(repo, {});

      const created = service.scheduleTask(
        'Generate morning briefing',
        JSON.stringify({ kind: 'interval', intervalMs: 3_600_000 }),
        'operator',
        { intentText: 'Morning Digest' },
      );
      const originalNextRun = created.next_run;
      expect(originalNextRun).toBeTruthy();

      // Mutate only the prompt (payload change): the next run stays.
      const promptEdited = await service.updateTask(created.id, {
        command: 'Generate morning briefing with weather report',
      });
      expect(promptEdited?.command).toBe('Generate morning briefing with weather report');
      expect(promptEdited?.next_run).toBe(originalNextRun);

      // Change the schedule explicitly: the next run is recomputed.
      const scheduleEdited = await service.updateTask(created.id, {
        schedule: JSON.stringify({ kind: 'interval', intervalMs: 7_200_000 }),
      });
      expect(scheduleEdited?.schedule).toBe(JSON.stringify({ kind: 'interval', intervalMs: 7_200_000 }));
      expect(scheduleEdited?.next_run).not.toBe(originalNextRun);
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
      const payload = buildAnthropicRequestBody({
        modelName: 'claude-3-7-sonnet-20250219',
        reasoningEffort: 'high',
      });

      expect(payload.thinking).toEqual({
        type: 'enabled',
        budget_tokens: 10_000,
      });
      expect(payload.temperature).toBe(1.0);
      expect(payload.max_tokens).toBe(11_024);
    });

    it('preserves reasoning in OpenAICompatibleAdapter when effort is configured', () => {
      const payload = buildOpenAiRequestBody({
        modelName: 'o3-mini',
        reasoningEffort: 'high',
      });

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
