/**
 * Voice steering bridge — connects duplex voice turns to live run steering.
 *
 * When the operator speaks while a background run is active, the transcript is
 * routed to the run's steering stream (the same path as CLI/web live steering)
 * instead of opening a disconnected chat turn. Barge-in keeps aborting the
 * current voice turn; this bridge adds the "steer the active task" direction.
 */

import { getRiskPolicyPostureService } from '../../domain/security/RiskPolicyPostureService.js';
import type { RiskPolicyCategoryId } from '../../domain/security/RiskPolicyEngine.js';

export const VOICE_STEERING_BRIDGE_VERSION = 'voice-steering-bridge/v1' as const;

export type VoiceSteeringTarget = {
  runId: string;
  sessionId: string | null;
  status: string;
  updatedAt: string;
};

export type VoiceSteeringCandidate = {
  shouldSteer: boolean;
  target: VoiceSteeringTarget | null;
  reason: string;
  /** Transcript routed to the agent chat path when false. */
  fallback: 'chat' | 'steered';
};

export type VoiceSteeringBridgeDeps = {
  listActiveRuns: () => Array<VoiceSteeringTarget>;
  recordSteering: (input: {
    runId: string;
    text: string;
    source: string;
    surface?: string | null;
  }) => { ok: boolean; steeringId?: string | null; error?: string | null };
  projectRoot?: string;
};

/** Free text never activates steering; only structured channel metadata does. */
export type VoiceSteeringBridgeInput = {
  transcript: string;
  duplexSessionId: string;
  /** Explicit operator binding: the duplex session was opened bound to a run. */
  boundRunId?: string | null;
  /** Structured flag from the voice surface (e.g. a "steer mode" toggle). */
  steeringMode?: boolean;
};

export class VoiceSteeringBridge {
  private readonly deps: VoiceSteeringBridgeDeps;

  constructor(deps: VoiceSteeringBridgeDeps) {
    this.deps = deps;
  }

  /**
   * Decide whether a duplex transcript should steer an active run.
   * Structured binding only: a run bound to the duplex session or an explicit
   * steering flag. Free text alone never activates steering.
   */
  public resolveCandidate(input: VoiceSteeringBridgeInput): VoiceSteeringCandidate {
    const text = String(input.transcript || '').trim();
    if (!text) {
      return { shouldSteer: false, target: null, reason: 'Empty transcript.', fallback: 'chat' };
    }

    const activeRuns = this.deps.listActiveRuns();
    if (activeRuns.length === 0) {
      return { shouldSteer: false, target: null, reason: 'No active run to steer.', fallback: 'chat' };
    }

    const boundId = String(input.boundRunId || '').trim();
    if (boundId) {
      const bound = activeRuns.find((run) => run.runId === boundId) || null;
      if (!bound) {
        return {
          shouldSteer: false,
          target: null,
          reason: `Bound run ${boundId} is not active anymore.`,
          fallback: 'chat',
        };
      }
      return {
        shouldSteer: true,
        target: bound,
        reason: `Bound run ${bound.runId} is active.`,
        fallback: 'steered',
      };
    }

    if (input.steeringMode === true && activeRuns.length === 1) {
      return {
        shouldSteer: true,
        target: activeRuns[0],
        reason: `Steering mode bound to the single active run ${activeRuns[0].runId}.`,
        fallback: 'steered',
      };
    }

    if (input.steeringMode === true && activeRuns.length > 1) {
      return {
        shouldSteer: false,
        target: null,
        reason: 'Multiple active runs: bind the duplex session to one run first.',
        fallback: 'chat',
      };
    }

    return {
      shouldSteer: false,
      target: null,
      reason: 'No structured binding to an active run; transcript goes to chat.',
      fallback: 'chat',
    };
  }

  /**
   * Route a duplex transcript as live steering. Returns the ack or an honest
   * failure the voice surface can speak back.
   */
  public async steer(input: VoiceSteeringBridgeInput): Promise<{
    ok: boolean;
    steered: boolean;
    steeringId: string | null;
    runId: string | null;
    reason: string;
  }> {
    const candidate = this.resolveCandidate(input);
    if (!candidate.shouldSteer || !candidate.target) {
      return {
        ok: true,
        steered: false,
        steeringId: null,
        runId: null,
        reason: candidate.reason,
      };
    }

    const result = this.deps.recordSteering({
      runId: candidate.target.runId,
      text: input.transcript,
      source: `voice-duplex:${input.duplexSessionId}`,
    });
    if (!result.ok) {
      return {
        ok: false,
        steered: false,
        steeringId: null,
        runId: candidate.target.runId,
        reason: result.error || 'Steering was rejected by the active run.',
      };
    }
    return {
      ok: true,
      steered: true,
      steeringId: result.steeringId || null,
      runId: candidate.target.runId,
      reason: 'Steering accepted by the active run.',
    };
  }

  /**
   * Voice-announced policy check: when the operator asks to relax a sensitive
   * category by voice mid-run, the announcement honors the current posture
   * (the engine still rejects agent-originated relaxation at decide() time).
   */
  public describePosture(category: RiskPolicyCategoryId): string {
    const service = getRiskPolicyPostureService({ projectRoot: this.deps.projectRoot || process.cwd() });
    const posture = service.getPosture(category);
    return `${category} is ${posture}. Use policy.risk.set to change it.`;
  }
}

/** Minimal gateway surface the bridge needs — avoids coupling to the full gateway. */
export type VoiceSteeringGatewayLike = {
  listRuns: (limit?: number) => Array<{
    id: string;
    sessionId?: string | null;
    status: string;
    updatedAt: string;
  }>;
  steer: (input: {
    sessionId?: string | null;
    text: string;
    source: string;
    queueItemId?: string;
  }) => {
    ok: boolean;
    run?: { id: string } | null;
    steering?: { id: string } | null;
    error?: string | null;
  };
};

const ACTIVE_RUN_STATUSES = new Set(['running', 'pending', 'queued', 'planning']);

function isAgentGatewayRunStatusActive(status: string): boolean {
  return ACTIVE_RUN_STATUSES.has(String(status || '').toLowerCase());
}

/**
 * Build a bridge bound to a live agent gateway. Returns null when the gateway
 * lacks the required surface so callers degrade to plain chat honestly.
 */
export function createVoiceSteeringBridgeFromGateway(
  gateway: VoiceSteeringGatewayLike,
  projectRoot?: string,
): VoiceSteeringBridge | null {
  if (!gateway || typeof gateway.listRuns !== 'function' || typeof gateway.steer !== 'function') {
    return null;
  }
  return new VoiceSteeringBridge({
    projectRoot,
    listActiveRuns: () => gateway
      .listRuns(50)
      .filter((run) => isAgentGatewayRunStatusActive(run.status))
      .map((run) => ({
        runId: run.id,
        sessionId: run.sessionId ?? null,
        status: run.status,
        updatedAt: run.updatedAt,
      })),
    recordSteering: ({ runId, text, source }) => {
      const run = gateway
        .listRuns(50)
        .find((entry) => entry.id === runId);
      if (!run) {
        return { ok: false, error: 'active_run_not_found' };
      }
      const result = gateway.steer({
        sessionId: run.sessionId ?? null,
        text,
        source,
      });
      if (!result.ok) {
        return { ok: false, error: result.error || 'steering_rejected' };
      }
      return { ok: true, steeringId: result.steering?.id || null };
    },
  });
}
