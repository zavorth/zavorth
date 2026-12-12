import type { WebSocket } from 'ws';
import {
  buildGatewayControlHeartbeatEvent,
  buildGatewayControlReadyEvent,
  mapGatewayControlRealtimeEventKind,
  normalizeGatewayControlReplayMode,
} from './controlSocketProtocol.js';
import {
  buildGatewayControlHydrateEvent,
  buildGatewayControlResourceEvent,
} from './controlSocketHydrate.js';

import type {
  GatewayCallerAuthContext,
  GatewayConnectionState,
  GatewayControlReplayMode,
  GatewayControlSocketDeps,
  GatewayControlSocketSend,
} from './controlSocketTypes.js';

export async function initializeGatewayControlConnection(input: {
  ws: WebSocket;
  sessionId: string;
  url: URL;
  deps: GatewayControlSocketDeps;
  send: GatewayControlSocketSend;
  callerContext?: GatewayCallerAuthContext | null;
  activateSession: (
    state: GatewayConnectionState,
    sessionId: string,
    replayMode: GatewayControlReplayMode,
  ) => Promise<void>;
  onMessage: (state: GatewayConnectionState, rawMessage: string) => Promise<void>;
}): Promise<void> {
  const state: GatewayConnectionState = {
    sessionId: input.sessionId,
    heartbeat: null,
    unsubscribe: null,
    controlPlane: null,
    callerContext: input.callerContext ?? null,
  };

  const heartbeatIntervalMs = Number(input.deps.heartbeatIntervalMs || 15_000) || 15_000;
  const replayMode = normalizeGatewayControlReplayMode(input.url.searchParams.get('replay'));

  // Requests are answered from the moment the socket opens: the message
  // listener is installed BEFORE hydration, so a client that talks during
  // the replay window is answered instead of silently dropped.
  input.ws.on('message', (message) => {
    void input.onMessage(state, message.toString());
  });

  await input.activateSession(state, input.sessionId, replayMode);

  state.heartbeat = setInterval(() => {
    input.send(buildGatewayControlHeartbeatEvent(state.sessionId));
  }, heartbeatIntervalMs);

  input.ws.on('close', () => {
    if (state.heartbeat) {
      clearInterval(state.heartbeat);
    }
    if (state.unsubscribe) {
      state.unsubscribe();
    }
  });
}

export async function activateGatewayControlSession(input: {
  state: GatewayConnectionState;
  sessionId: string;
  deps: GatewayControlSocketDeps;
  replayMode: GatewayControlReplayMode;
  send: GatewayControlSocketSend;
}): Promise<void> {
  if (input.state.unsubscribe) {
    input.state.unsubscribe();
    input.state.unsubscribe = null;
  }

  input.deps.ensureSession(input.sessionId);
  input.state.sessionId = input.sessionId;

  const chatId = input.deps.getChatId(input.sessionId);
  const immediateControlPlane = {
    preferredTransport: 'ws' as const,
    availableTransports: ['http', 'sse', 'ws'] as Array<'http' | 'sse' | 'ws'>,
    websocketPath: '/api/domain/surface/web/gateway/ws',
    ssePath: '/api/domain/surface/web/events',
    statePath: '/api/domain/surface/web/state',
    historyPath: '/api/domain/surface/web/gateway/sessions/history',
    sendPath: '/api/domain/surface/web/gateway/sessions/send',
    spawnPath: '/api/domain/surface/web/gateway/sessions/spawn',
    heartbeatIntervalMs: Number(input.deps.heartbeatIntervalMs || 15_000) || 15_000,
    reconnectStrategy: 'reuse-session-state' as const,
    sessionId: input.sessionId,
    chatId,
  };
  input.state.controlPlane = immediateControlPlane;

  // Emit `ready` and attach realtime listener immediately so the client can
  // send RPCs (`ping`, `agents.list`, `session.create`) without stalling 20s+.
  input.send(buildGatewayControlReadyEvent({
    sessionId: input.sessionId,
    chatId,
    controlPlane: immediateControlPlane,
  }));

  input.state.unsubscribe = input.deps.subscribeRealtime(input.sessionId, (event) => {
    input.send({
      type: 'event',
      sessionId: input.state.sessionId,
      channel: 'realtime',
      event: {
        ...event,
        kind: mapGatewayControlRealtimeEventKind(event),
      },
    });
  });

  void (async () => {
    await input.deps.captureBaseline(input.sessionId);
    const runtime = await input.deps.buildRuntime({
      sessionId: input.sessionId,
      chatId,
      userId: input.deps.getUserId(),
    });
    input.state.controlPlane = runtime.controlPlane;

    input.send({
      type: 'runtime',
      sessionId: input.sessionId,
      payload: runtime,
    });

    const hydrateEvent = await buildGatewayControlHydrateEvent({
      sessionId: input.sessionId,
      replayMode: input.replayMode,
      deps: input.deps,
    });
    if (hydrateEvent) {
      input.send(hydrateEvent);
    }
  })().catch(() => undefined);

  // Resource collection spawns external OS probes (WSL/Docker); emit in the
  // background so initial WS readiness and RPC dispatch never stall.
  void buildGatewayControlResourceEvent({
    sessionId: input.sessionId,
    deps: input.deps,
  })
    .then((resourceEvent) => {
      if (resourceEvent) {
        input.send(resourceEvent);
      }
    })
    .catch(() => undefined);
}
