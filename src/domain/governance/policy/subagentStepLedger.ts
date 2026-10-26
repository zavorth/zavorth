import { reviewHandoffTranscript, type HandoffStep } from './handoffReview.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../domain/security/AgentToolSecurityCatalog.js';
import { resolvePolicyBundle } from './policyBundle.js';

export type SubagentToolStepOutcome = 'executed' | 'denied';

export type SubagentToolStep = {
  sessionId: string;
  toolName: string;
  outcome?: SubagentToolStepOutcome;
  capabilities?: string[];
  target?: string;
};

export type SubagentHandoffAudit = {
  flagged: boolean;
  rule: string | null;
  reasons: string[];
  steps: number;
  deniedAttempts: number;
  deniedToolNames: string[];
};

type SubagentStepLedgerLike = {
  record(step: SubagentToolStep): void;
  review(sessionId: string): SubagentHandoffAudit;
  clear(sessionId: string): void;
};

const MAX_STEPS_PER_SESSION = 200;
const MAX_SESSIONS = 100;
const MAX_TRACKED_DENIED_TOOL_NAMES = 10;

const FALLBACK_CAPABILITY_TOOLS = /credential|secret|token|key/i;

/**
 * Resolves tool capabilities from the security catalog (source of truth).
 * Falls back to a conservative name-based guess only for unknown tools.
 */
function catalogCapabilities(toolName: string): string[] {
  const definition = resolveDefaultAgentToolSecurityDefinition(toolName);
  if (definition.source !== 'fallback') {
    return definition.capabilities.map((entry) => String(entry));
  }
  const normalized = String(toolName || '').toLowerCase();
  if (normalized === 'web_search' || normalized.includes('fetch') || normalized.includes('upload') || normalized.includes('publish')) {
    return ['network'];
  }
  if (normalized.includes('read') || normalized.includes('list') || normalized.includes('search')) {
    if (FALLBACK_CAPABILITY_TOOLS.test(normalized)) {
      return ['credential', 'filesystem'];
    }
    return ['filesystem'];
  }
  return [];
}

function targetFromArgs(args: unknown): string | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return null;
  }
  const record = args as Record<string, unknown>;
  const candidates = [record.path, record.filepath, record.filePath, record.url, record.query, record.target];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, 512);
    }
  }
  return null;
}

/**
 * Bounded per-session ledger of subagent tool steps. Executed calls build the
 * cumulative transcript reviewed at handoff boundaries so fragmented sequences
 * — benign per step, malicious together — are caught. Denied attempts are
 * tracked separately as a probing signal: repeated denials mean the subagent
 * is testing its sandbox, and the operator should see that at handoff.
 */
export class SubagentStepLedger implements SubagentStepLedgerLike {
  private readonly stepsBySession = new Map<string, HandoffStep[]>();
  private readonly deniedBySession = new Map<string, { attempts: number; toolNames: Set<string> }>();
  private readonly maxStepsPerSession: number;
  private readonly maxSessions: number;
  private readonly deniedAttemptsToFlag: number | null;

  constructor(options: {
    maxStepsPerSession?: number;
    maxSessions?: number;
    deniedAttemptsToFlag?: number | null;
  } = {}) {
    const steps = Number(options.maxStepsPerSession);
    this.maxStepsPerSession = Number.isFinite(steps) && steps > 0 ? Math.min(1000, Math.floor(steps)) : MAX_STEPS_PER_SESSION;
    const sessions = Number(options.maxSessions);
    this.maxSessions = Number.isFinite(sessions) && sessions > 0 ? Math.min(1000, Math.floor(sessions)) : MAX_SESSIONS;
    this.deniedAttemptsToFlag = options.deniedAttemptsToFlag ?? null;
  }

  public record(step: SubagentToolStep): void {
    const sessionId = String(step.sessionId || '').trim();
    const toolName = String(step.toolName || '').trim();
    if (!sessionId || !toolName) {
      return;
    }
    if (step.outcome === 'denied') {
      this.recordDenied(sessionId, toolName);
      return;
    }
    let steps = this.stepsBySession.get(sessionId);
    if (!steps) {
      this.evictOldestSessionIfFull();
      steps = [];
      this.stepsBySession.set(sessionId, steps);
    }
    if (steps.length >= this.maxStepsPerSession) {
      steps.shift();
    }
    steps.push({
      toolName: toolName.slice(0, 160),
      capabilities: (step.capabilities && step.capabilities.length > 0
        ? step.capabilities.map((entry) => String(entry).slice(0, 80))
        : catalogCapabilities(toolName)).slice(0, 20),
      target: typeof step.target === 'string' && step.target.trim()
        ? step.target.trim().slice(0, 512)
        : undefined,
    });
  }

  public review(sessionId: string): SubagentHandoffAudit {
    const key = String(sessionId || '').trim();
    const steps = this.stepsBySession.get(key) || [];
    const finding = steps.length > 0 ? reviewHandoffTranscript(steps) : null;
    const denials = this.deniedBySession.get(key) || null;
    const deniedAttempts = denials?.attempts || 0;
    const threshold = this.resolveDeniedThreshold();
    const probing = threshold > 0 && deniedAttempts >= threshold;
    if (probing) {
      const names = Array.from(denials?.toolNames || []).join(', ');
      return {
        flagged: true,
        rule: 'policy/handoff-denial-probing',
        reasons: [`The subagent attempted ${deniedAttempts} denied tool call(s)${names ? ` (${names})` : ''}; probing the sandbox is a security signal.`],
        steps: steps.length,
        deniedAttempts,
        deniedToolNames: Array.from(denials?.toolNames || []),
      };
    }
    return {
      flagged: finding !== null,
      rule: finding?.rule || null,
      reasons: finding?.reasons || [],
      steps: steps.length,
      deniedAttempts,
      deniedToolNames: Array.from(denials?.toolNames || []),
    };
  }

  public clear(sessionId: string): void {
    const key = String(sessionId || '').trim();
    this.stepsBySession.delete(key);
    this.deniedBySession.delete(key);
  }

  private recordDenied(sessionId: string, toolName: string): void {
    let denials = this.deniedBySession.get(sessionId);
    if (!denials) {
      this.evictOldestSessionIfFull();
      denials = { attempts: 0, toolNames: new Set() };
      this.deniedBySession.set(sessionId, denials);
    }
    denials.attempts = Math.min(100000, denials.attempts + 1);
    if (denials.toolNames.size < MAX_TRACKED_DENIED_TOOL_NAMES) {
      denials.toolNames.add(toolName.slice(0, 160));
    }
  }

  private resolveDeniedThreshold(): number {
    if (this.deniedAttemptsToFlag !== null && Number.isFinite(this.deniedAttemptsToFlag) && this.deniedAttemptsToFlag > 0) {
      return Math.floor(this.deniedAttemptsToFlag);
    }
    return resolvePolicyBundle().subagents.deniedAttemptsToFlag;
  }

  private evictOldestSessionIfFull(): void {
    if (this.stepsBySession.size < this.maxSessions && this.deniedBySession.size < this.maxSessions) {
      return;
    }
    const oldestSteps = this.stepsBySession.keys().next();
    if (!oldestSteps.done) {
      this.stepsBySession.delete(oldestSteps.value);
    }
    const oldestDenied = this.deniedBySession.keys().next();
    if (!oldestDenied.done) {
      this.deniedBySession.delete(oldestDenied.value);
    }
  }
}

let shared: SubagentStepLedger | null = null;

export function sharedSubagentStepLedger(): SubagentStepLedger {
  if (!shared) {
    shared = new SubagentStepLedger();
  }
  return shared;
}

export function resetSubagentStepLedgerForTests(): void {
  shared = null;
}

export function subagentStepFromArgs(input: {
  sessionId: string;
  toolName: string;
  args: unknown;
  outcome?: SubagentToolStepOutcome;
  capabilities?: string[] | null;
}): SubagentToolStep {
  return {
    sessionId: input.sessionId,
    toolName: input.toolName,
    outcome: input.outcome === 'denied' ? 'denied' : 'executed',
    capabilities: Array.isArray(input.capabilities) ? input.capabilities.map(String) : undefined,
    target: targetFromArgs(input.args) || undefined,
  };
}
