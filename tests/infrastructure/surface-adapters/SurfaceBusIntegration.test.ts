/**
 * SurfaceBusIntegration tests — validates the closing integration between
 * the Frente C surface adapters and the resilient AgentControlEventBus:
 *
 * - Publication on the bus is reflected simultaneously in AG-UI 1.0 and
 *   Vercel AI SDK wire formats (with monotonic sequence ids on the frames).
 * - Reconnection handshake: ordered historical delta replayed from a cursor
 *   (Last-Event-ID / fromSequenceId) before the live stream opens, with
 *   strict dedup between the replay window and the live leg.
 * - Take-the-Wheel takeovers (active preemption) surface as the canonical
 *   interrupt frames: INTERRUPT (AG-UI) and the synthetic agent_interrupt
 *   tool call (Vercel), carrying scopes and preemption telemetry.
 *
 * Uses the real AgentTurnControl + SqliteTurnControlStore + AgentControlEventBus
 * against in-memory SQLite for end-to-end fidelity.
 */

import {
  AGUIAdapter,
  AguiEventTypes,
  SurfaceAdapterRegistry,
  VercelAIAdapter,
  VercelStreamPrefixes,
  VERCEL_INTERRUPT_TOOL_NAME,
} from '../../../src/infrastructure/surface-adapters/index.js';
import { AgentControlEventBus } from '../../../src/domain/agent-control/AgentControlEventBus.js';
import { AgentTurnControl } from '../../../src/domain/agent-control/AgentTurnControl.js';
import { SqliteTurnControlStore } from '../../../src/domain/agent-control/SqliteTurnControlStore.js';

/** Parses an AG-UI SSE frame into its id line and JSON data. */
function parseSseFrame(raw: string): { id: number | null; data: Record<string, unknown> } {
  let id: number | null = null;
  let data: Record<string, unknown> = {};
  for (const line of raw.split('\n')) {
    if (line.startsWith('id: ')) {
      id = Number(line.slice(4));
    }
    if (line.startsWith('data: ')) {
      data = JSON.parse(line.slice(6)) as Record<string, unknown>;
    }
  }
  return { id, data };
}

/** Parses a Vercel Data Stream Protocol line into prefix and JSON body. */
function parseVercelLine(raw: string): { prefix: string; body: Record<string, unknown> } {
  return { prefix: raw.slice(0, 2), body: JSON.parse(raw.slice(2)) as Record<string, unknown> };
}

interface Harness {
  bus: AgentControlEventBus;
  control: AgentTurnControl;
  registry: SurfaceAdapterRegistry;
  aguiFrames: string[];
  vercelLines: string[];
  closeAll(): void;
}

/** Wires one shared bus to both protocols through the real turn control. */
function createHarness(): Harness {
  const store = new SqliteTurnControlStore({ dbPath: ':memory:' });
  const bus = new AgentControlEventBus();
  const control = new AgentTurnControl(store, { eventBus: bus });
  const registry = new SurfaceAdapterRegistry().register(new AGUIAdapter()).register(new VercelAIAdapter());

  const aguiFrames: string[] = [];
  const vercelLines: string[] = [];
  const detachAgui = registry.attachToEventBus(bus, 'ag-ui', (frame) => {
    if (typeof frame === 'string') aguiFrames.push(frame);
  });
  const detachVercel = registry.attachToEventBus(bus, 'vercel-ai', (frame) => {
    if (typeof frame === 'string') vercelLines.push(frame);
  });

  return {
    bus,
    control,
    registry,
    aguiFrames,
    vercelLines,
    closeAll() {
      detachAgui();
      detachVercel();
    },
  };
}

describe('SurfaceBusIntegration — simultaneous multi-protocol publication', () => {
  it('reflects a takeover on the bus in both AG-UI and Vercel formats at once', async () => {
    const harness = createHarness();

    await harness.control.takeWheel({ scope: 'docker:*', reason: 'guardian review' });

    // AG-UI: exactly one INTERRUPT frame carrying the takeover context.
    expect(harness.aguiFrames).toHaveLength(1);
    const agui = parseSseFrame(harness.aguiFrames[0] ?? '');
    expect(agui.data.type).toBe(AguiEventTypes.Interrupt);
    expect(agui.data.reason).toBe('guardian review');
    expect(agui.data.scopes).toEqual(['docker:*']);
    expect(agui.data.preemptedCount).toBe(0);
    // Sequence id rides on the SSE id line (Last-Event-ID support).
    expect(agui.id).toBe(1);

    // Vercel: synthetic agent_interrupt tool call (start + result).
    expect(harness.vercelLines).toHaveLength(2);
    const start = parseVercelLine(harness.vercelLines[0] ?? '');
    expect(start.prefix).toBe(VercelStreamPrefixes.ToolCallStart);
    expect(start.body.toolName).toBe(VERCEL_INTERRUPT_TOOL_NAME);
    const result = parseVercelLine(harness.vercelLines[1] ?? '');
    expect(result.prefix).toBe(VercelStreamPrefixes.ToolCallResult);
    const interruptResult = result.body.result as {
      reason: string;
      scopes: string[];
      preemptedCount: number;
    };
    expect(interruptResult.reason).toBe('guardian review');
    expect(interruptResult.scopes).toEqual(['docker:*']);
    expect(interruptResult.preemptedCount).toBe(0);

    harness.closeAll();
  });

  it('maps handBack to RUN_STARTED (the agent resumes driving)', async () => {
    const harness = createHarness();
    await harness.control.takeWheel();
    harness.aguiFrames.length = 0;
    harness.vercelLines.length = 0;

    await harness.control.handBack('human finished reviewing');

    expect(harness.aguiFrames).toHaveLength(1);
    const agui = parseSseFrame(harness.aguiFrames[0] ?? '');
    expect(agui.data.type).toBe(AguiEventTypes.RunStarted);
    expect(agui.id).toBe(2);
  });

  it('drops shadow audit events that have no surface representation', async () => {
    const harness = createHarness();
    await harness.control.takeWheel({ scope: 'docker:*' });
    const framesBefore = harness.aguiFrames.length;

    await harness.control.barrier.admitHumanCommand('default', {
      toolName: 'docker:build',
      surface: 'terminal',
    });

    // The audit event stays on the bus (semantic graph) but produces no frame.
    expect(harness.aguiFrames.length).toBe(framesBefore);
    expect(harness.bus.getEventsAfter('default', 0).length).toBeGreaterThan(framesBefore);
    harness.closeAll();
  });
});

describe('SurfaceBusIntegration — active preemption as interrupt frames', () => {
  it('surfaces a preempting takeover as canonical interrupt frames with telemetry', async () => {
    const harness = createHarness();
    const admission = await harness.control.barrier.admit('default', {
      toolName: 'docker:build',
      surface: 'terminal',
    });
    expect(admission).not.toBeNull();

    const result = await harness.control.takeWheel({ scope: 'docker:*', reason: 'preempt docker' });

    expect(admission?.signal.aborted).toBe(true);
    expect(result.preemptedCount).toBe(1);

    // AG-UI: INTERRUPT with the preemption telemetry.
    expect(harness.aguiFrames).toHaveLength(1);
    const agui = parseSseFrame(harness.aguiFrames[0] ?? '');
    expect(agui.data.type).toBe(AguiEventTypes.Interrupt);
    expect(agui.data.preemptedCount).toBe(1);
    expect(agui.data.scopes).toEqual(['docker:*']);
    expect(agui.data.reason).toBe('preempt docker');

    // Vercel: synthetic interrupt tool call result carries the same telemetry.
    const vercelResult = parseVercelLine(harness.vercelLines[1] ?? '');
    const interruptResult = vercelResult.body.result as { preemptedCount: number; reason: string };
    expect(interruptResult.preemptedCount).toBe(1);
    expect(interruptResult.reason).toBe('preempt docker');
  });
});

describe('SurfaceBusIntegration — reconnection handshake with cursor replay', () => {
  function seedEvents(bus: AgentControlEventBus, count: number): void {
    for (let index = 1; index <= count; index += 1) {
      bus.dispatch('session-replay', {
        type: 'agent.message.content',
        payload: { delta: `chunk-${index}` },
      });
    }
  }

  it('replays the ordered historical delta from a cursor, then streams live without duplication', () => {
    const bus = new AgentControlEventBus();
    const registry = new SurfaceAdapterRegistry().register(new AGUIAdapter());
    const frames: string[] = [];
    seedEvents(bus, 5);

    // Reconnect with Last-Event-ID semantics: cursor at sequence 3.
    const connection = registry.connectWithReplay(
      bus,
      'ag-ui',
      (frame) => {
        if (typeof frame === 'string') frames.push(frame);
      },
      { sessionId: 'session-replay', fromSequenceId: 3 },
    );

    // Historical delta: chunks 4 and 5 only, in order, with sequence ids.
    expect(frames).toHaveLength(2);
    const replayed = frames.map(parseSseFrame);
    expect(replayed[0]?.id).toBe(4);
    expect(replayed[0]?.data.delta).toBe('chunk-4');
    expect(replayed[1]?.id).toBe(5);
    expect(replayed[1]?.data.delta).toBe('chunk-5');
    expect(connection.getLastSequence()).toBe(5);

    // Live leg: new events stream after the replayed history.
    bus.dispatch('session-replay', { type: 'agent.message.content', payload: { delta: 'live-chunk' } });
    expect(frames).toHaveLength(3);
    const live = parseSseFrame(frames[2] ?? '');
    expect(live.id).toBe(6);
    expect(live.data.delta).toBe('live-chunk');
    expect(connection.getLastSequence()).toBe(6);

    connection.close();
    bus.dispatch('session-replay', { type: 'agent.message.content', payload: { delta: 'after-close' } });
    expect(frames).toHaveLength(3);
  });

  it('replays the full retained window when no cursor is provided', () => {
    const bus = new AgentControlEventBus();
    const registry = new SurfaceAdapterRegistry().register(new VercelAIAdapter());
    const lines: string[] = [];
    seedEvents(bus, 4);

    const connection = registry.connectWithReplay(
      bus,
      'vercel-ai',
      (frame) => {
        if (typeof frame === 'string') lines.push(frame);
      },
      { sessionId: 'session-replay' },
    );

    expect(lines).toHaveLength(4);
    // Vercel text frames are bare JSON strings: 0:"chunk-N"
    const deltas = lines.map((line) => parseVercelLine(line).body);
    expect(deltas).toEqual(['chunk-1', 'chunk-2', 'chunk-3', 'chunk-4']);
    expect(connection.getLastSequence()).toBe(4);
  });

  it('does not duplicate envelopes already replayed when the live leg opens', () => {
    const bus = new AgentControlEventBus();
    const registry = new SurfaceAdapterRegistry().register(new AGUIAdapter());
    const frames: string[] = [];
    seedEvents(bus, 3);

    registry.connectWithReplay(
      bus,
      'ag-ui',
      (frame) => {
        if (typeof frame === 'string') frames.push(frame);
      },
      { sessionId: 'session-replay' },
    );
    expect(frames).toHaveLength(3);

    // A second connection from cursor 0 replays the full window again, and
    // live events land on both connections exactly once.
    const secondFrames: string[] = [];
    const second = registry.connectWithReplay(
      bus,
      'ag-ui',
      (frame) => {
        if (typeof frame === 'string') secondFrames.push(frame);
      },
      { sessionId: 'session-replay' },
    );
    expect(secondFrames).toHaveLength(3);

    bus.dispatch('session-replay', { type: 'agent.message.content', payload: { delta: 'shared-live' } });
    expect(frames).toHaveLength(4);
    expect(secondFrames).toHaveLength(4);

    // Other sessions never leak into a connection bound to one session.
    bus.dispatch('session-other', { type: 'agent.message.content', payload: { delta: 'foreign' } });
    expect(frames).toHaveLength(4);
    second.close();
  });
});
