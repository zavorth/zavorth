import type { GatewayControlEventKind } from '../../../contracts/channel/GatewayContract.js';
import {
  GATEWAY_CONTRACT_VERSION,
  GATEWAY_WS_PROTOCOL_VERSION,
} from '../../../contracts/channel/GatewayContract.js';
import type { ZavorthGatewayRuntimeSnapshot } from '../application/ZavorthGatewayRuntimeService.js';
import type { WebRealtimeEvent } from '../../surface/infrastructure/session/WebRealtimeService.js';
import type {
  GatewayControlReplayMode,
  GatewayControlSocketEvent,
  GatewayControlSocketReady,
} from './controlSocketTypes.js';

export const GATEWAY_CONTROL_SOCKET_METHODS = [
  'hello',
  'ping',
  'subscribe',
  'cron.manage',
  'session.create',
  'session.list',
  'session.patch',
  'session.state',
  'chat.history',
  'chat.send',
  'chat.abort',
  'config.set',
  'agents.list',
  'agents.create',
  'agents.update',
  'agents.get',
  'agents.delete',
  'sessions.groups.list',
  'sessions.groups.create',
  'sessions.groups.update',
  'sessions.groups.delete',
  'room.send',
  'room.history',
  'conversation.list',
  'conversation.get',
  'conversation.create',
  'conversation.update',
  'category.list',
  'category.create',
  'category.update',
  'category.delete',
  'permission.list',
  'permission.set',
  'permission.delete',
  'space.list',
  'space.create',
  'space.update',
  'space.delete',
  'space.members.list',
  'space.members.updateRole',
  'space.members.remove',
  'space.peer.ping',
  'transport.endpoints.list',
  'invite.list',
  'invite.create',
  'invite.revoke',
  'invite.accept',
  'conversation.typing.set',
  'conversation.dm',
  'conversation.join',
  'conversation.leave',
  'conversation.members.add',
  'conversation.members.remove',
  'conversation.send',
  'conversation.reconcile',
  'conversation.audit.list',
  'message.list',
  'message.update',
  'message.delete',
  'thread.list',
  'thread.reply',
  'pin.add',
  'pin.remove',
  'pin.list',
  'reaction.toggle',
  'reaction.list',
  'follow.set',
  'follow.list',
  'mention.list',
  'mention.read',
  'conversation.approval.list',
  'conversation.approval.decide',
  'conversation.approval.reconcile',
  'conversation.approval.audit.list',
  'decision.list',
  'decision.get',
  'decision.answer',
  'decision.reconcile',
  'decision.cancel',
  'approval.list',
  'approval.resolve',
  'artifact.list',
  'artifact.diff',
  'memory.recall.preview',
  'memory.sources.list',
  'runtime.mode.get',
  'runtime.mode.set',
  'runtime.modeEscalation.get',
  'runtime.modeEscalation.resolve',
  'capability.list',
  'capability.enable',
  'capability.disable',
  'command.exec',
  'canvas.document.read',
  'canvas.document.write',
  'canvas.document.generate',
  'design.export',
  'design.formats',
  'design.connections',
  'design.connect',
  'design.disconnect',
  'selfmod.preview',
  'selfmod.apply',
  'selfmod.rollback',
  'gateway.runtime',
  'personas.list',
  'personas.describe',
  'personas.bringIntoBeing',
  'personas.revise',
  'personas.dismiss',
  'personas.roster',
  'personas.home',
  'personas.invoke',
  'personas.setFace',
  'habits.list',
  'habits.place',
  'habits.pause',
  'habits.dismiss',
  'circles.list',
  'circles.create',
  'circles.rename',
  'circles.dismiss',
  'circles.post',
  'circles.chooseSeat',
  'circles.deliberate',
  'personas.forge',
  'personas.export',
  'personas.import',
  'personas.theaRoster',
  'personas.theaDelegate',
  'personas.swarmWorker',
  'circles.pause',
  'circles.resume',
  'attention.snapshot',
] as const;

export const GATEWAY_CONTROL_SOCKET_REPLAY_MODES: GatewayControlReplayMode[] = [
  'none',
  'state',
  'full',
];

export function normalizeGatewayControlReplayMode(value: unknown): GatewayControlReplayMode {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'none' || normalized === 'state' || normalized === 'full') {
    return normalized;
  }
  return 'state';
}

export function buildGatewayControlReadyEvent(input: {
  sessionId: string;
  chatId: string;
  controlPlane: ZavorthGatewayRuntimeSnapshot['controlPlane'];
}): GatewayControlSocketReady {
  return {
    type: 'ready',
    protocolVersion: GATEWAY_WS_PROTOCOL_VERSION,
    contractVersion: GATEWAY_CONTRACT_VERSION,
    sessionId: input.sessionId,
    chatId: input.chatId,
    methods: [...GATEWAY_CONTROL_SOCKET_METHODS],
    replayModes: [...GATEWAY_CONTROL_SOCKET_REPLAY_MODES],
    controlPlane: input.controlPlane,
  };
}

export function buildGatewayControlHeartbeatEvent(sessionId: string): GatewayControlSocketEvent {
  return {
    type: 'heartbeat',
    sessionId,
    createdAt: new Date().toISOString(),
  };
}

export function mapGatewayControlRealtimeEventKind(event: WebRealtimeEvent): GatewayControlEventKind {
  switch (event.type) {
    case 'snapshot':
      return 'session';
    case 'message':
      return 'chat';
    case 'task':
    case 'workflow':
      return 'agent';
    case 'tool':
      return 'tool';
    case 'permission':
      return 'approval';
    case 'ping':
    default:
      return 'tick';
  }
}
