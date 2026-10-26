import { AgentContextTaintTracker, globalAgentContextTaintTracker } from '../../domain/security/sentinel/AgentContextTaintTracker.js';

export type SessionOperatorRole = 'owner' | 'operator' | 'guest';
export type SessionPermissionAction = 'read' | 'suggest' | 'write' | 'execute';

export interface SessionOperatorPresence {
  sessionId: string;
  operatorId: string;
  displayName: string;
  role: SessionOperatorRole;
  avatar?: string;
  color: string;
  activeView?: string;
  activeAction?: string;
  cursor?: { x: number; y: number };
  selectionNodeId?: string;
  statusText?: string;
  isTyping: boolean;
  lastSeenAt: string;
}

export interface SessionHeartbeatInput {
  sessionId: string;
  operatorId: string;
  displayName: string;
  role?: SessionOperatorRole;
  avatar?: string;
  color?: string;
  activeView?: string;
  activeAction?: string;
  cursor?: { x: number; y: number };
  selectionNodeId?: string;
  statusText?: string;
  isTyping?: boolean;
}

export interface PermissionEvaluationResult {
  allowed: boolean;
  reason: string;
}

export const DEFAULT_OPERATOR_COLORS = [
  '#38bdf8', // sky
  '#f16a21', // amber/orange
  '#a78bfa', // purple
  '#22c55e', // green
  '#fb7185', // rose
  '#eab308', // yellow
] as const;

export function deriveOperatorColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % DEFAULT_OPERATOR_COLORS.length;
  return DEFAULT_OPERATOR_COLORS[index] || '#38bdf8';
}

export class SessionPresenceService {
  private readonly presenceMap = new Map<string, SessionOperatorPresence>();
  private readonly taintTracker: AgentContextTaintTracker;
  private readonly now: () => Date;

  public constructor(options?: {
    taintTracker?: AgentContextTaintTracker;
    now?: () => Date;
  }) {
    this.taintTracker = options?.taintTracker || globalAgentContextTaintTracker;
    this.now = options?.now || (() => new Date());
  }

  private compositeKey(sessionId: string, operatorId: string): string {
    return `${sessionId.trim()}:${operatorId.trim()}`;
  }

  public recordHeartbeat(input: SessionHeartbeatInput): SessionOperatorPresence {
    const sessionId = input.sessionId.trim();
    const operatorId = input.operatorId.trim();
    const key = this.compositeKey(sessionId, operatorId);

    const existing = this.presenceMap.get(key);
    const role: SessionOperatorRole = input.role || existing?.role || 'guest';
    const color = input.color || existing?.color || deriveOperatorColor(operatorId);
    const lastSeenAt = this.now().toISOString();

    const presence: SessionOperatorPresence = {
      sessionId,
      operatorId,
      displayName: input.displayName.trim() || existing?.displayName || `Operator-${operatorId.slice(0, 6)}`,
      role,
      avatar: input.avatar ?? existing?.avatar,
      color,
      activeView: input.activeView ?? existing?.activeView,
      activeAction: input.activeAction ?? existing?.activeAction,
      cursor: input.cursor ?? existing?.cursor,
      selectionNodeId: input.selectionNodeId ?? existing?.selectionNodeId,
      statusText: input.statusText ?? existing?.statusText,
      isTyping: input.isTyping ?? existing?.isTyping ?? false,
      lastSeenAt,
    };

    this.presenceMap.set(key, presence);
    return { ...presence };
  }

  public listActiveOperators(sessionId: string, maxAgeMs = 30_000): SessionOperatorPresence[] {
    const trimmedSession = sessionId.trim();
    const currentMs = this.now().getTime();
    const active: SessionOperatorPresence[] = [];

    for (const [key, presence] of this.presenceMap.entries()) {
      if (presence.sessionId !== trimmedSession) {
        continue;
      }
      const ageMs = currentMs - Date.parse(presence.lastSeenAt);
      if (ageMs > maxAgeMs) {
        this.presenceMap.delete(key);
      } else {
        active.push({ ...presence });
      }
    }

    return active;
  }

  public setTypingStatus(sessionId: string, operatorId: string, isTyping: boolean): boolean {
    const key = this.compositeKey(sessionId, operatorId);
    const existing = this.presenceMap.get(key);
    if (!existing) {
      return false;
    }
    existing.isTyping = isTyping;
    existing.lastSeenAt = this.now().toISOString();
    return true;
  }

  public leaveSession(sessionId: string, operatorId: string): boolean {
    const key = this.compositeKey(sessionId, operatorId);
    return this.presenceMap.delete(key);
  }

  public clearSession(sessionId: string): void {
    const trimmed = sessionId.trim();
    for (const [key, presence] of this.presenceMap.entries()) {
      if (presence.sessionId === trimmed) {
        this.presenceMap.delete(key);
      }
    }
  }

  public evaluatePermission(
    sessionId: string,
    operatorId: string,
    action: SessionPermissionAction,
    explicitTaintedOverride?: boolean,
  ): PermissionEvaluationResult {
    const key = this.compositeKey(sessionId, operatorId);
    const presence = this.presenceMap.get(key);
    const role: SessionOperatorRole = presence?.role || 'guest';

    const isTainted = explicitTaintedOverride !== undefined
      ? explicitTaintedOverride
      : this.taintTracker.isTainted(sessionId);

    // Fail-closed invariant: When a session is TAINTED, guest writes/executes are locked out
    if (isTainted && (action === 'write' || action === 'execute') && role === 'guest') {
      return {
        allowed: false,
        reason: `Session "${sessionId}" is TAINTED: guest ${action} operations are locked out by security policy.`,
      };
    }

    // Role capability matrix
    switch (role) {
      case 'owner':
        return { allowed: true, reason: 'Owner has full session authority.' };

      case 'operator':
        if (isTainted && action === 'execute') {
          return {
            allowed: false,
            reason: `Session "${sessionId}" is TAINTED: operator execution requires explicit untaint lease.`,
          };
        }
        return { allowed: true, reason: `Operator permitted to perform ${action}.` };

      case 'guest':
        if (action === 'read' || action === 'suggest') {
          return { allowed: true, reason: `Guest permitted to perform ${action}.` };
        }
        return {
          allowed: false,
          reason: `Guest cannot perform ${action} without elevated role or explicit capability grant.`,
        };

      default:
        return { allowed: false, reason: 'Unknown operator role.' };
    }
  }
}
