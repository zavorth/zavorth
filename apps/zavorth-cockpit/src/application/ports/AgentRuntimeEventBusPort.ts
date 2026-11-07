import type { RuntimeConnectivityState } from '../../domain/telemetry/NodeHealth';
import type { MissionActionEnvelope } from '../../domain/mission/MissionActionEnvelope';

export type AgentRuntimeIncomingEvent =
  | { type: 'turn_start'; missionId: string; turnIndex: number; modelId: string }
  | { type: 'thought_chunk'; missionId: string; text: string; durationMs?: number }
  | { type: 'content_chunk'; missionId: string; text: string }
  | { type: 'action_requested'; missionId: string; action: MissionActionEnvelope }
  | { type: 'action_completed'; missionId: string; actionId: string; result: Record<string, unknown> | string }
  | { type: 'turn_complete'; missionId: string; promptTokens: number; completionTokens: number; cachedTokens?: number; durationMs: number }
  | { type: 'stream_error'; missionId: string; error: string; code?: string }
  | { type: 'telemetry_heartbeat'; latencyMs: number; activeMissions: number; uptimeSeconds: number };

export interface AgentRuntimeOutgoingDispatch {
  readonly missionId: string;
  readonly prompt: string;
  readonly modelId?: string;
  readonly attachments?: readonly { readonly name: string; readonly uri: string }[];
}

export interface AgentRuntimeEventBusPort {
  connect(): Promise<void>;
  disconnect(): void;
  getConnectivityState(): RuntimeConnectivityState;
  subscribe(listener: (event: AgentRuntimeIncomingEvent) => void): () => void;
  dispatchPrompt(dispatch: AgentRuntimeOutgoingDispatch): Promise<void>;
  sendApprovalDecision(requestId: string, approved: boolean, comment?: string): Promise<void>;
  interruptMission(missionId: string): Promise<void>;
}
