/**
 * ISurfaceAdapter — canonical contract for universal surface adapters
 * (Frente C, Section 4.3 of SYNTHESIS_COPILOTKIT_HERMES_AGUI.md).
 *
 * Adapters translate internal agent-run runtime events into protocol-specific
 * payloads and serialize them for the wire (SSE / WebSocket). Zero domain
 * imports: all runtime contracts are structural so adapters stay layer-pure.
 */

/** Wire protocols supported by surface adapters. */
export type OutputProtocol = 'ag-ui' | 'vercel-ai' | 'web-realtime' | 'acp';

/** Feature matrix advertised by each adapter. */
export interface SurfaceAdapterCapabilities {
  supportsInterrupts: boolean;
  supportsStateDelta: boolean;
  supportsStateSnapshot: boolean;
  supportsSubagentEvents: boolean;
}

/** Internal agent-run runtime event (normalized envelope). */
export type AgentRunRuntimeEvent = {
  type: string;
  payload?: Record<string, unknown>;
  emittedAt: string;
};

/** Protocol-specific payload ready for serialization. */
export interface SurfacePayload {
  type: string;
  data: unknown;
  /** Monotonic sequence id from the source bus envelope (Last-Event-ID support). */
  id?: number;
}

/** Canonical adapter contract. */
export interface ISurfaceAdapter {
  readonly protocol: OutputProtocol;
  readonly capabilities: SurfaceAdapterCapabilities;
  translate(event: AgentRunRuntimeEvent): SurfacePayload[];
  serialize(payload: SurfacePayload): string | Uint8Array;
}

/**
 * Canonical internal event names (blueprint Section 4.2 mapping table).
 * The runtime bus emits real event names (see RuntimeEventAliases) which the
 * adapters normalize to these canonical names before translating.
 */
export const InternalRunEventTypes = {
  RunStarted: 'agent.run.started',
  RunFinished: 'agent.run.finished',
  RunError: 'agent.run.error',
  MessageStart: 'agent.message.start',
  MessageContent: 'agent.message.content',
  MessageEnd: 'agent.message.end',
  ToolStart: 'agent.tool.start',
  ToolArgs: 'agent.tool.args',
  ToolEnd: 'agent.tool.end',
  ToolResult: 'agent.tool.result',
  StateSnapshot: 'agent.state.snapshot',
  StateDelta: 'agent.state.delta',
  StepStarted: 'agent.step.started',
  StepFinished: 'agent.step.finished',
  Interrupt: 'agent.interrupt',
  MessagesSnapshot: 'agent.messages.snapshot',
  ReasoningDelta: 'agent.reasoning.delta',
  ReasoningEnd: 'agent.reasoning.end',
} as const;

/** Canonical names as a runtime set for normalization. */
const canonicalEventTypes = new Set<string>(Object.values(InternalRunEventTypes));

/**
 * Real AgentRunRuntimeEventType names (AgentRunService bus) mapped to the
 * canonical internal names so adapters work against the live bus unchanged.
 */
export const RuntimeEventAliases: Record<string, string> = {
  'agent.run.created': InternalRunEventTypes.RunStarted,
  'agent.execution.started': InternalRunEventTypes.StepStarted,
  'agent.execution.completed': InternalRunEventTypes.StepFinished,
  'agent.execution.failed': InternalRunEventTypes.RunError,
  'agent.run.completed': InternalRunEventTypes.RunFinished,
  'agent.approval.requested': InternalRunEventTypes.Interrupt,
  'agent.adapter.proof.required': InternalRunEventTypes.Interrupt,
  // AgentControlEventBus takeover lifecycle (Take the Wheel v2):
  // a takeover (with active preemption) surfaces as the canonical interrupt;
  // handing back control restarts the agent run on the surface.
  'agent-control.turn.taken': InternalRunEventTypes.Interrupt,
  'agent-control.turn.handed_back': InternalRunEventTypes.RunStarted,
  'agent.widget.state_changed': InternalRunEventTypes.StateDelta,
  'agent.widget.state': InternalRunEventTypes.StateSnapshot,
};

/**
 * Normalizes a raw bus event type to the canonical internal name.
 * Canonical names pass through; stream events are resolved from the payload
 * phase (start/delta/done) by the adapters themselves.
 */
export function normalizeInternalEventType(
  type: string,
  payload?: Record<string, unknown>,
): string {
  if (canonicalEventTypes.has(type)) {
    return type;
  }
  const alias = RuntimeEventAliases[type];
  if (alias) {
    return alias;
  }
  // Live stream events collapse into message/tool families by payload phase.
  if (type === 'agent.stream.assistant') {
    const phase = String(payload?.phase ?? '');
    if (phase === 'start') {
      return InternalRunEventTypes.MessageStart;
    }
    if (phase === 'done' || payload?.done === true) {
      return InternalRunEventTypes.MessageEnd;
    }
    return InternalRunEventTypes.MessageContent;
  }
  if (type === 'agent.stream.tool') {
    const status = String(payload?.status ?? '');
    if (status === 'success' || status === 'error' || payload?.result || payload?.output) {
      return InternalRunEventTypes.ToolResult;
    }
    return InternalRunEventTypes.ToolStart;
  }
  if (type === 'agent.skill.evolution.candidate' || type === 'agent.policy.evaluated') {
    // Governance events have no surface representation.
    return '';
  }
  return type;
}

/** RFC 6902 JSON Patch operation (STATE_DELTA fidelity: array, never object). */
export interface JsonPatchOperation {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test';
  path: string;
  value?: unknown;
}

/**
 * Fidelity rule 5: strips null-valued optional fields recursively so optional
 * nulls never reach the wire.
 */
export function omitOptionalNulls<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== null && item !== undefined)
      .map((item) => omitOptionalNulls(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry === null || entry === undefined) {
        continue;
      }
      result[key] = omitOptionalNulls(entry);
    }
    return result as unknown as T;
  }
  return value;
}

/** Extracts the first present string alias from a payload. */
export function firstString(payload: Record<string, unknown> | undefined, keys: string[]): string | null {
  for (const key of keys) {
    const raw = payload?.[key];
    if (typeof raw === 'string' && raw.length > 0) {
      return raw;
    }
  }
  return null;
}

/** Extracts the first present value alias from a payload. */
export function firstValue(payload: Record<string, unknown> | undefined, keys: string[]): unknown {
  for (const key of keys) {
    const raw = payload?.[key];
    if (raw !== undefined && raw !== null) {
      return raw;
    }
  }
  return undefined;
}
