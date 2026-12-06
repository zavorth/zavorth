import { createHash } from 'node:crypto';

import { AgentRunService } from '../../../src/domain/execution/infrastructure/agent/AgentRunService.js';
import {
  AgentRunLlmRequestBuilder,
  appendDynamicSystemReminders,
  buildStableLlmRequestPrefix,
} from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunLlmRequestBuilder.js';

jest.setTimeout(120000);

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

describe('AgentRunLlmRequestBuilder KV-cache prefix stability', () => {
  it('freezes {systemPrompt, toolSignatures, inheritedMemory} and appends dynamic reminders after user turn', () => {
    const initial = buildStableLlmRequestPrefix({
      systemPrompt: 'Base stable system prompt.',
      toolSignatures: ['read_file', 'grep'],
      inheritedMemory: [{ role: 'assistant', content: 'Previous summary of workspace' }],
      now: () => new Date('2026-11-18T00:00:00.000Z'),
    });
    expect(initial.reusedFrozenPrefix).toBe(false);
    expect(initial.prefix.toolSignatures).toEqual(['read_file', 'grep']);

    const output = appendDynamicSystemReminders({
      baseSystemPrompt: 'Attempted drifting system prompt that must be ignored',
      toolSignatures: ['drifted_tool'],
      frozenPrefix: initial.prefix,
      userMessage: { role: 'user', content: 'Inspect src/domain/shared/ports/executionPorts.ts' },
      dynamicReminders: [
        { category: 'steering', source: 'operator', content: 'Focus on types only.' },
        { category: 'workspace-delta', content: 'File executionPorts.ts modified.' },
      ],
    });

    expect(output.reusedFrozenPrefix).toBe(true);
    expect(output.appendedReminderCount).toBe(2);
    expect(output.messages[0]).toEqual({
      role: 'system',
      content: 'Base stable system prompt.',
      cacheBreakpoint: true,
    });
    expect(output.messages[1]).toEqual({
      role: 'assistant',
      content: 'Previous summary of workspace',
    });
    expect(output.messages[2]).toEqual({
      role: 'user',
      content: 'Inspect src/domain/shared/ports/executionPorts.ts',
    });
    expect(output.messages[3]?.content).toContain('<system-reminder category="steering" source="operator">');
    expect(output.messages[3]?.content).toContain('Focus on types only.');
    expect(output.messages[4]?.content).toContain('<system-reminder category="workspace-delta">');
    expect(output.messages[4]?.content).toContain('File executionPorts.ts modified.');
  });

  it('keeps messages[0] byte-identical across mid-turn steering, tool deltas, and dynamic updates', () => {
    const service = new AgentRunService({
      now: () => new Date('2026-11-18T10:00:00.000Z'),
      idFactory: (prefix) => `${prefix}-kv`,
    });
    const request = {
      userId: 'operator',
      channel: 'cli' as const,
      sessionId: 'session-kv-stable',
      text: 'Analyze test suite stability',
      requestedTools: ['read_file'],
    };
    const run = service.createRun(request);
    const builder = new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => 'Never invent tool execution.',
    });

    const turn1Messages = builder.buildMessages(run, request);
    expect(turn1Messages).toHaveLength(2);
    expect(turn1Messages[0]?.cacheBreakpoint).toBe(true);
    expect(turn1Messages[1]).toEqual({
      role: 'user',
      content: 'Analyze test suite stability',
    });
    const turn1PrefixHash = sha256(String(turn1Messages[0]?.content ?? ''));

    // Mutate dynamic run state mid-turn: add events, accepted steering, tool disclosure delta, and metadata updates.
    run.events.push({
      id: 'evt-1',
      kind: 'tool-call',
      title: 'Executed read_file',
      detail: 'Read 20 lines',
      createdAt: '2026-11-18T10:00:05.000Z',
    } as typeof run.events[number]);

    run.steering.push({
      id: 'steer-1',
      ackId: 'ack-1',
      text: 'Prioritize verification gate checks before refactoring.',
      source: 'desktop-ws',
      status: 'accepted',
      createdAt: '2026-11-18T10:00:06.000Z',
      updatedAt: '2026-11-18T10:00:06.000Z',
    });

    run.toolExposure.tools = [
      ...run.toolExposure.tools,
      {
        id: 'late_disclosed_tool',
        name: 'late_disclosed_tool',
        description: 'Dynamically disclosed mid-turn tool',
        category: 'workspace',
        exposed: true,
      } as typeof run.toolExposure.tools[number],
    ];

    run.metadata = {
      ...run.metadata,
      dynamicContextUpdates: [{ source: 'runtime', content: 'Worker memory pressure normal.' }],
      workspaceContextUpdates: ['tests/runtime/agent/ modified during turn'],
      memoryDeltas: ['Remember zero-any rule across all new ports.'],
    };

    const turn2Messages = builder.buildMessages(run, request);
    const turn2PrefixHash = sha256(String(turn2Messages[0]?.content ?? ''));

    expect(turn2PrefixHash).toBe(turn1PrefixHash);
    expect(turn2Messages[1]).toEqual(turn1Messages[1]);

    const tailContent = turn2Messages
      .slice(2)
      .map((msg) => msg.content)
      .join('\n');
    expect(tailContent).toContain('<system-reminder category="steering"');
    expect(tailContent).toContain('Prioritize verification gate checks before refactoring.');
    expect(tailContent).toContain('<system-reminder category="tool-disclosure"');
    expect(tailContent).toContain('late_disclosed_tool');
    expect(tailContent).toContain('<system-reminder category="runtime-notice"');
    expect(tailContent).toContain('Worker memory pressure normal.');
    expect(tailContent).toContain('<system-reminder category="workspace-delta"');
    expect(tailContent).toContain('tests/runtime/agent/ modified during turn');
    expect(tailContent).toContain('<system-reminder category="memory-delta"');
    expect(tailContent).toContain('Remember zero-any rule across all new ports.');
  });

  it('carries the real inline audio bytes on the user message instead of metadata', () => {
    const service = new AgentRunService({
      now: () => new Date('2026-12-05T10:00:00.000Z'),
      idFactory: (prefix) => `${prefix}-inline`,
    });
    const inlineData = [{ mimeType: 'audio/wav', data: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEA' }];
    const request = {
      userId: 'operator',
      channel: 'web' as const,
      sessionId: 'session-inline-audio',
      text: 'Please listen to the attached audio and respond.',
      requestedTools: ['media.understand'],
      inlineData,
    };
    const run = service.createRun(request);
    const builder = new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => 'Never invent tool execution.',
    });

    const messages = builder.buildMessages(run, request);
    const userMessage = messages.find((message) => message.role === 'user');
    expect(userMessage).toEqual({
      role: 'user',
      content: 'Please listen to the attached audio and respond.',
      inlineData,
    });
  });

  it('keeps the user message free of inlineData when the request carries none', () => {
    const service = new AgentRunService({
      now: () => new Date('2026-12-05T10:00:00.000Z'),
      idFactory: (prefix) => `${prefix}-inline-empty`,
    });
    const request = {
      userId: 'operator',
      channel: 'web' as const,
      sessionId: 'session-inline-empty',
      text: 'Plain text turn',
    };
    const run = service.createRun(request);
    const builder = new AgentRunLlmRequestBuilder({
      hallucinationInstruction: () => 'Never invent tool execution.',
    });

    const userMessage = builder.buildMessages(run, request).find((message) => message.role === 'user');
    expect(userMessage).toEqual({ role: 'user', content: 'Plain text turn' });
  });
});
