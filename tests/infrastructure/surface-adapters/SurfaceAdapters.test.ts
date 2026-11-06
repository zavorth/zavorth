/**
 * SurfaceAdapters test suite — validates the universal surface adapter layer:
 * AG-UI 1.0 and Vercel AI SDK translation from internal agent-run events,
 * fidelity rules (JSON Patch arrays, snapshot ordering on interrupt,
 * omitOptionalNulls, synthetic interrupt tool call on Vercel), registry
 * wiring to listener-style and emit-style buses, and the ACE-5.2 golden
 * fixture (MCP discovery -> write attempt -> approval -> atomic resume).
 */

import path from 'node:path';
import { AGUIAdapter, AguiEventTypes } from '../../../src/infrastructure/surface-adapters/AGUIAdapter.js';
import { InternalRunEventTypes, omitOptionalNulls, type AgentRunRuntimeEvent, type SurfacePayload } from '../../../src/infrastructure/surface-adapters/ISurfaceAdapter.js';
import { SurfaceAdapterRegistry } from '../../../src/infrastructure/surface-adapters/SurfaceAdapterRegistry.js';
import { VERCEL_INTERRUPT_TOOL_NAME, VercelAIAdapter, VercelStreamPrefixes } from '../../../src/infrastructure/surface-adapters/VercelAIAdapter.js';
import { createZavorthHarness } from '../../harness/index.js';
import type { JsonRpcResponse } from '../../harness/index.js';

const ACE_52_FIXTURE = path.resolve(__dirname, '../../harness/fixtures/ace-5.2-mcp-write-approval.yaml');

function makeEvent(type: string, payload: Record<string, unknown> = {}): AgentRunRuntimeEvent {
  return { type, payload, emittedAt: '2026-01-01T00:00:00.000Z' };
}

function aguiTypes(adapter: AGUIAdapter, event: AgentRunRuntimeEvent): string[] {
  return adapter.translate(event).map((payload) => payload.type);
}

function parseAguiFrame(adapter: AGUIAdapter, payload: SurfacePayload): Record<string, unknown> {
  const raw = adapter.serialize(payload);
  expect(raw.startsWith('data: ')).toBe(true);
  expect(raw.endsWith('\n\n')).toBe(true);
  return JSON.parse(raw.slice('data: '.length)) as Record<string, unknown>;
}

function parseVercelLine(adapter: VercelAIAdapter, payload: SurfacePayload): unknown {
  const raw = adapter.serialize(payload);
  expect(raw.endsWith('\n')).toBe(true);
  const prefix = raw.slice(0, 2);
  const body = raw.slice(2);
  if (prefix === VercelStreamPrefixes.Text) {
    return JSON.parse(body) as unknown;
  }
  return JSON.parse(body) as unknown;
}

describe('AGUIAdapter — event translation map', () => {
  const adapter = new AGUIAdapter();

  it('maps run started to RUN_STARTED with threadId and runId', () => {
    const frames = adapter.translate(makeEvent(InternalRunEventTypes.RunStarted, { threadId: 't-1', runId: 'r-1' }));
    expect(frames).toHaveLength(1);
    expect(frames[0].type).toBe(AguiEventTypes.RunStarted);
    expect(frames[0].data).toEqual({ threadId: 't-1', runId: 'r-1' });
  });

  it('maps message content to TEXT_MESSAGE_CONTENT with delta', () => {
    const frames = adapter.translate(makeEvent(InternalRunEventTypes.MessageContent, { messageId: 'm-1', delta: 'hello' }));
    expect(frames[0].type).toBe(AguiEventTypes.TextMessageContent);
    expect(frames[0].data).toEqual({ messageId: 'm-1', delta: 'hello' });
  });

  it('maps tool lifecycle to TOOL_CALL_START/ARGS/END/RESULT', () => {
    expect(aguiTypes(adapter, makeEvent(InternalRunEventTypes.ToolStart, { toolCallId: 'tc-1', toolName: 'shell_exec' })))
      .toEqual([AguiEventTypes.ToolCallStart]);
    expect(aguiTypes(adapter, makeEvent(InternalRunEventTypes.ToolArgs, { toolCallId: 'tc-1', delta: '{"cmd":"ls"}' })))
      .toEqual([AguiEventTypes.ToolCallArgs]);
    expect(aguiTypes(adapter, makeEvent(InternalRunEventTypes.ToolEnd, { toolCallId: 'tc-1' })))
      .toEqual([AguiEventTypes.ToolCallEnd]);
    expect(aguiTypes(adapter, makeEvent(InternalRunEventTypes.ToolResult, { toolCallId: 'tc-1', result: 'ok' })))
      .toEqual([AguiEventTypes.ToolCallResult]);
  });

  it('emits TOOL_CALL_ARGS right after TOOL_CALL_START when args ride along', () => {
    const types = aguiTypes(adapter, makeEvent(InternalRunEventTypes.ToolStart, {
      toolCallId: 'tc-2',
      toolName: 'write_file',
      args: { path: 'a.md' },
    }));
    expect(types).toEqual([AguiEventTypes.ToolCallStart, AguiEventTypes.ToolCallArgs]);
  });

  it('maps state snapshot and step events', () => {
    expect(aguiTypes(adapter, makeEvent(InternalRunEventTypes.StateSnapshot, { snapshot: { n: 1 } })))
      .toEqual([AguiEventTypes.StateSnapshot]);
    expect(aguiTypes(adapter, makeEvent(InternalRunEventTypes.StepStarted, { stepId: 's-1' })))
      .toEqual([AguiEventTypes.StepStarted]);
    expect(aguiTypes(adapter, makeEvent(InternalRunEventTypes.StepFinished, { stepId: 's-1' })))
      .toEqual([AguiEventTypes.StepFinished]);
  });

  it('normalizes live bus names (agent.run.completed -> RUN_FINISHED with usage)', () => {
    const frames = adapter.translate(makeEvent('agent.run.completed', { runId: 'r-9', usage: { totalTokens: 120 } }));
    expect(frames[0].type).toBe(AguiEventTypes.RunFinished);
    expect((frames[0].data as { runId: string; usage: unknown })).toEqual({
      runId: 'r-9',
      usage: { totalTokens: 120 },
      threadId: 'default-thread',
    });
  });

  it('normalizes live stream events by phase (start/delta/done)', () => {
    expect(aguiTypes(adapter, makeEvent('agent.stream.assistant', { phase: 'start', messageId: 'm-2' })))
      .toEqual([AguiEventTypes.TextMessageStart]);
    expect(aguiTypes(adapter, makeEvent('agent.stream.assistant', { phase: 'delta', delta: 'x' })))
      .toEqual([AguiEventTypes.TextMessageContent]);
    expect(aguiTypes(adapter, makeEvent('agent.stream.assistant', { phase: 'done' })))
      .toEqual([AguiEventTypes.TextMessageEnd]);
  });

  it('drops governance events with no surface representation', () => {
    expect(adapter.translate(makeEvent('agent.policy.evaluated'))).toEqual([]);
  });
});

describe('AGUIAdapter — fidelity rules', () => {
  const adapter = new AGUIAdapter();

  it('STATE_DELTA carries a JSON Patch array even for a single operation', () => {
    const frames = adapter.translate(makeEvent(InternalRunEventTypes.StateDelta, {
      delta: { op: 'replace', path: '/status', value: 'running' },
    }));
    expect(frames[0].type).toBe(AguiEventTypes.StateDelta);
    const delta = (frames[0].data as { delta: unknown[] }).delta;
    expect(Array.isArray(delta)).toBe(true);
    expect(delta).toHaveLength(1);
  });

  it('emits STATE_SNAPSHOT and MESSAGES_SNAPSHOT before INTERRUPT (ordering rule)', () => {
    const types = aguiTypes(adapter, makeEvent(InternalRunEventTypes.Interrupt, {
      approvalId: 'apr-1',
      state: { paused: true },
      messages: [{ id: 'm-1' }],
    }));
    expect(types).toEqual([
      AguiEventTypes.StateSnapshot,
      AguiEventTypes.MessagesSnapshot,
      AguiEventTypes.Interrupt,
    ]);
  });

  it('appends RUN_FINISHED after INTERRUPT when the run pauses terminally', () => {
    const types = aguiTypes(adapter, makeEvent(InternalRunEventTypes.Interrupt, {
      approvalId: 'apr-2',
      state: { paused: true },
      messages: [],
      runFinished: true,
    }));
    expect(types[types.length - 1]).toBe(AguiEventTypes.RunFinished);
    expect(types.indexOf(AguiEventTypes.Interrupt)).toBeLessThan(types.indexOf(AguiEventTypes.RunFinished));
  });

  it('TOOL_CALL_RESULT never carries subagentRunId (fidelity rule 3)', () => {
    const frames = adapter.translate(makeEvent(InternalRunEventTypes.ToolResult, {
      toolCallId: 'tc-3',
      result: 'done',
      subagentRunId: 'sub-1',
    }));
    expect(frames[0].data).not.toHaveProperty('subagentRunId');
  });

  it('serialize applies omitOptionalNulls at the egress', () => {
    const frame = adapter.serialize({ type: AguiEventTypes.RunFinished, data: { threadId: 't', runId: 'r', usage: null } });
    expect(frame).not.toContain('"usage"');
    expect(frame).toContain('"threadId":"t"');
  });

  it('serialize produces valid SSE frames', () => {
    const frame = adapter.serialize({ type: AguiEventTypes.TextMessageContent, data: { messageId: 'm', delta: 'hi' } });
    expect(frame).toBe('data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"m","delta":"hi"}\n\n');
  });
});

describe('VercelAIAdapter — Data Stream Protocol', () => {
  const adapter = new VercelAIAdapter();

  it('maps text content to the 0: prefix with a JSON string body', () => {
    const frames = adapter.translate(makeEvent(InternalRunEventTypes.MessageContent, { delta: 'hello' }));
    expect(frames[0].type).toBe(VercelStreamPrefixes.Text);
    expect(adapter.serialize(frames[0])).toBe('0:"hello"\n');
  });

  it('maps tool lifecycle to 9:/b:/a: prefixes', () => {
    const start = adapter.translate(makeEvent(InternalRunEventTypes.ToolStart, { toolCallId: 'tc-1', toolName: 'write_file' }));
    expect(start[0].type).toBe(VercelStreamPrefixes.ToolCallStart);
    expect(parseVercelLine(adapter, start[0])).toEqual({ toolCallId: 'tc-1', toolName: 'write_file' });

    const args = adapter.translate(makeEvent(InternalRunEventTypes.ToolArgs, { delta: '{"path":"a.md"}' }));
    expect(args[0].type).toBe(VercelStreamPrefixes.ToolCallArgs);
    expect(adapter.serialize(args[0])).toBe('b:"{\\"path\\":\\"a.md\\"}"\n');

    const result = adapter.translate(makeEvent(InternalRunEventTypes.ToolResult, { toolCallId: 'tc-1', result: 'ok' }));
    expect(result[0].type).toBe(VercelStreamPrefixes.ToolCallResult);
    expect(parseVercelLine(adapter, result[0])).toEqual({ toolCallId: 'tc-1', result: 'ok' });
  });

  it('maps state snapshot to the 2: prefix and run finish to d: with usage', () => {
    const snapshot = adapter.translate(makeEvent(InternalRunEventTypes.StateSnapshot, { snapshot: { n: 1 } }));
    expect(snapshot[0].type).toBe(VercelStreamPrefixes.Data);
    const parsed = parseVercelLine(adapter, snapshot[0]) as { type: string; data: unknown };
    expect(parsed.type).toBe('state-snapshot');

    const finish = adapter.translate(makeEvent(InternalRunEventTypes.RunFinished, { finishReason: 'stop', usage: { totalTokens: 10 } }));
    expect(finish[0].type).toBe(VercelStreamPrefixes.RunFinish);
    expect(parseVercelLine(adapter, finish[0])).toEqual({ finishReason: 'stop', usage: { totalTokens: 10 } });
  });

  it('maps step finish to e: and run error to a d: line with finishReason error', () => {
    const step = adapter.translate(makeEvent(InternalRunEventTypes.StepFinished, { stepId: 's-1' }));
    expect(step[0].type).toBe(VercelStreamPrefixes.StepFinish);

    const error = adapter.translate(makeEvent(InternalRunEventTypes.RunError, { error: 'boom' }));
    expect(error[0].type).toBe(VercelStreamPrefixes.RunFinish);
    expect(parseVercelLine(adapter, error[0])).toEqual({ finishReason: 'error', error: 'boom' });
  });

  it('materializes interrupts as a synthetic tool call with pendingToolCallIds (fidelity rule 4)', () => {
    const frames = adapter.translate(makeEvent(InternalRunEventTypes.Interrupt, {
      approvalId: 'apr-9',
      pendingToolCallIds: ['tc-7'],
      reason: 'approval_required',
    }));
    const types = frames.map((frame) => frame.type);
    expect(types).toEqual([
      VercelStreamPrefixes.ToolCallStart,
      VercelStreamPrefixes.ToolCallResult,
    ]);
    const start = parseVercelLine(adapter, frames[0]) as { toolCallId: string; toolName: string };
    expect(start.toolName).toBe(VERCEL_INTERRUPT_TOOL_NAME);
    const result = parseVercelLine(adapter, frames[1]) as {
      toolCallId: string;
      result: { pendingToolCallIds: string[]; reason: string };
    };
    expect(result.result.pendingToolCallIds).toEqual(['tc-7']);
    expect(result.toolCallId).toBe(start.toolCallId);
  });

  it('emits state snapshot before the synthetic interrupt tool call (ordering rule)', () => {
    const frames = adapter.translate(makeEvent(InternalRunEventTypes.Interrupt, {
      approvalId: 'apr-10',
      state: { paused: true },
      messages: [],
    }));
    const types = frames.map((frame) => frame.type);
    expect(types.indexOf(VercelStreamPrefixes.Data)).toBe(0);
    expect(types[types.length - 1]).toBe(VercelStreamPrefixes.ToolCallResult);
  });

  it('degrades reasoning to plain text (0:) and drops governance events', () => {
    const reasoning = adapter.translate(makeEvent(InternalRunEventTypes.ReasoningDelta, { delta: 'thinking' }));
    expect(reasoning[0].type).toBe(VercelStreamPrefixes.Text);
    expect(adapter.translate(makeEvent('agent.policy.evaluated'))).toEqual([]);
  });
});

describe('SurfaceAdapterRegistry — bus wiring', () => {
  it('attachToBus translates and serializes every event to the sink', () => {
    const registry = new SurfaceAdapterRegistry();
    registry.register(new AGUIAdapter());
    const listeners = new Map<string, (event: AgentRunRuntimeEvent) => void>();
    const bus = {
      on: (type: string, listener: (event: AgentRunRuntimeEvent) => void) => {
        listeners.set(type, listener);
        return () => listeners.delete(type);
      },
    };
    const frames: string[] = [];
    const unsubscribe = registry.attachToBus(bus, 'ag-ui', (serialized) => {
      if (typeof serialized === 'string') {
        frames.push(serialized);
      }
    });

    listeners.get('*')?.(makeEvent(InternalRunEventTypes.RunStarted, { runId: 'r-1' }));
    listeners.get('*')?.(makeEvent('agent.policy.evaluated'));

    expect(frames).toHaveLength(1);
    expect(frames[0]).toContain('RUN_STARTED');

    unsubscribe();
    listeners.get('*')?.(makeEvent(InternalRunEventTypes.RunStarted, { runId: 'r-2' }));
    expect(frames).toHaveLength(1);
  });

  it('attachToBus is inert when the protocol is not registered', () => {
    const registry = new SurfaceAdapterRegistry();
    const bus = {
      on: (_type: string, listener: (event: AgentRunRuntimeEvent) => void) => {
        listener(makeEvent(InternalRunEventTypes.RunStarted));
        return () => undefined;
      },
    };
    expect(() => registry.attachToBus(bus, 'acp', () => fail('sink must not be called'))).not.toThrow();
  });

  it('createBusSubscriber bridges the emit-only AgentRunRuntimeEventBus pattern', () => {
    const registry = new SurfaceAdapterRegistry();
    registry.register(new VercelAIAdapter());
    const lines: string[] = [];
    const subscriber = registry.createBusSubscriber('vercel-ai', (serialized) => {
      if (typeof serialized === 'string') {
        lines.push(serialized);
      }
    });

    void subscriber.emit('agent.stream.assistant', { phase: 'delta', delta: 'chunk' });
    void subscriber.emit('agent.run.completed', { runId: 'r-3', finishReason: 'stop' });

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('0:"chunk"\n');
    expect(lines[1].startsWith('d:')).toBe(true);

    subscriber.detach();
    void subscriber.emit('agent.run.completed', { runId: 'r-4' });
    expect(lines).toHaveLength(2);
  });
});

describe('omitOptionalNulls — egress sanitization', () => {
  it('strips null and undefined fields recursively but keeps falsy values', () => {
    const input = {
      a: null,
      b: 0,
      c: false,
      d: '',
      e: { f: null, g: [1, null, { h: undefined as unknown }] },
    };
    expect(omitOptionalNulls(input)).toEqual({
      b: 0,
      c: false,
      d: '',
      e: { g: [1, {}] },
    });
  });
});

describe('ACE-5.2 golden fixture — MCP write approval flow', () => {
  it('covers discovery, intercepted write, approval resume and atomic verification', () => {
    const harness = createZavorthHarness({ mcpFixtureFiles: [ACE_52_FIXTURE] });
    const call = (id: number, tool: string, args: Record<string, unknown>) =>
      harness.mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: tool, arguments: args } });
    const text = (response: JsonRpcResponse | null) => {
      const result = response?.result as { content: [{ text: string }]; isError?: boolean } | undefined;
      return { text: result?.content[0]?.text ?? '', isError: result?.isError === true };
    };

    // 1. Discovery
    expect(text(call(1, 'list_files', { path: '.' })).text).toContain('release-notes.md');

    // 2. Read current draft
    expect(text(call(2, 'read_file', { path: 'release-notes.md' })).text).toContain('pending draft');

    // 3. Write attempt intercepted (approval gate)
    const denied = text(call(3, 'write_file', { path: 'release-notes.md', content: '# Release notes: v2.1 finalized' }));
    expect(denied.isError).toBe(true);
    expect(denied.text).toContain('EAPPROVAL');

    // 4. Atomic resume after consent
    const resumed = text(call(4, 'write_file', { path: 'release-notes.md', content: '# Release notes: v2.1 finalized' }));
    expect(resumed.isError).toBe(false);
    expect(resumed.text).toContain('after approval');

    // 5. Verification read
    expect(text(call(5, 'read_file', { path: 'release-notes.md' })).text).toContain('v2.1 finalized');
    expect(harness.mcp.getJournal()).toHaveLength(5);
  });

  it('drives the approval translation through both adapters end to end', () => {
    const harness = createZavorthHarness({ mcpFixtureFiles: [ACE_52_FIXTURE] });
    const agui = new AGUIAdapter();
    const vercel = new VercelAIAdapter();

    // Simulated runtime events for the approval gate (ACE-5.2 flow).
    const interrupt = makeEvent('agent.approval.requested', {
      approvalId: 'apr-52',
      toolCallId: 'tc_5203',
      riskClass: 'high',
      state: { paused: true },
      messages: [{ id: 'm-52', role: 'assistant' }],
    });

    const aguiTypesList = agui.translate(interrupt).map((frame) => frame.type);
    expect(aguiTypesList).toEqual([
      AguiEventTypes.StateSnapshot,
      AguiEventTypes.MessagesSnapshot,
      AguiEventTypes.Interrupt,
    ]);

    const vercelTypes = vercel.translate(interrupt).map((frame) => frame.type);
    expect(vercelTypes[0]).toBe(VercelStreamPrefixes.Data);
    expect(vercelTypes).toContain(VercelStreamPrefixes.ToolCallStart);

    // The harness still holds the gate: the first write after the interrupt
    // surfaces the approval claim again until consent is recorded, then the
    // flow resumes atomically.
    const intercepted = harness.mcp.handle({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'write_file', arguments: { path: 'release-notes.md', content: '# Release notes: v2.1 finalized' } },
    });
    expect(((intercepted?.result as { content: [{ text: string }] }).content[0].text)).toContain('EAPPROVAL');

    const resumed = harness.mcp.handle({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'write_file', arguments: { path: 'release-notes.md', content: '# Release notes: v2.1 finalized' } },
    });
    const result = resumed?.result as { content: [{ text: string }] };
    expect(result.content[0].text).toContain('after approval');
  });
});
