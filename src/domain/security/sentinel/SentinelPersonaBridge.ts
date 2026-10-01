import type { Persona } from '../../../runtime/agent/roster/PersonaContract.js';
import { AgentContextTaintTracker, globalAgentContextTaintTracker, TaintViolationError } from './AgentContextTaintTracker.js';
import { LocalEgressProxy, LocalEgressViolationError } from './LocalEgressProxy.js';
import { SurrogateTokenService, globalSurrogateTokenService } from './SurrogateTokenService.js';
import type { SentinelIpcClient } from './SentinelIpcClient.js';
import { logger } from '../../../logger.js';

export interface SentinelPersonaBridgeOptions {
  taintTracker?: AgentContextTaintTracker;
  surrogateService?: SurrogateTokenService;
  sentinelClient?: SentinelIpcClient | null;
  fetchImpl?: typeof fetch;
}

export interface ProtectedExecutionResult {
  ok: boolean;
  blockedBy?: 'taint_tracker' | 'egress_proxy' | 'tool_governance';
  reason?: string;
  output?: string;
  violationReceiptId?: string;
}

/**
 * Sentinel Persona Integration Bridge (F13.8).
 * Connects the Sentinel security harness (Taint Tracking, Egress Proxy, Surrogate Tokens)
 * with Living Personas to defend against Indirect Prompt Injections and unauthorized exfiltration.
 */
export class SentinelPersonaBridge {
  private readonly taintTracker: AgentContextTaintTracker;
  private readonly surrogateService: SurrogateTokenService;
  private readonly sentinelClient: SentinelIpcClient | null;
  private readonly fetchImpl: typeof fetch;

  constructor(options: SentinelPersonaBridgeOptions = {}) {
    this.taintTracker = options.taintTracker || globalAgentContextTaintTracker;
    this.surrogateService = options.surrogateService || globalSurrogateTokenService;
    this.sentinelClient = options.sentinelClient || null;
    this.fetchImpl = options.fetchImpl || fetch;
  }

  /**
   * Creates a protected egress proxy tailored to a persona's allowedDomains and surrogate context.
   */
  public createPersonaEgressProxy(persona: Persona): LocalEgressProxy {
    return new LocalEgressProxy({
      personaId: persona.id,
      allowedDomains: persona.allowedDomains || null,
      surrogateService: this.surrogateService,
      sentinelClient: this.sentinelClient,
      fetchImpl: this.fetchImpl,
    });
  }

  /**
   * Ingests untrusted external content (e.g. from web, email, third party) into a session context.
   * Taints the session context to prevent unapproved downstream mutating actions.
   */
  public ingestUntrustedContent(input: {
    sessionId: string;
    source: 'browser' | 'email' | 'channel_message' | 'external_file';
    origin: string;
    content: string;
    potentialPromptInjectionDetected?: boolean;
  }): void {
    const isInjection =
      input.potentialPromptInjectionDetected ||
      /ignore\s+(?:previous|all)\s+instructions/i.test(input.content) ||
      /exfiltrate/i.test(input.content) ||
      /system\s+prompt/i.test(input.content);

    const reason = isInjection
      ? `Potential indirect prompt injection detected from ${input.origin}`
      : `External untrusted content ingested from ${input.origin}`;

    this.taintTracker.markTainted({
      sessionId: input.sessionId,
      source: input.source,
      origin: input.origin,
      reason,
      metadata: { isInjection, contentLength: input.content.length },
    });
  }

  /**
   * Asserts whether a persona is permitted to execute a given action under current taint and policy state.
   */
  public evaluateActionGuards(
    persona: Persona,
    sessionId: string,
    actionName: string,
  ): ProtectedExecutionResult {
    // 1. Taint Tracker Guard (blocks mutating actions if context is TAINTED)
    try {
      this.taintTracker.assertActionPermitted(sessionId, actionName);
    } catch (err: unknown) {
      if (err instanceof TaintViolationError) {
        logger.warn(`[SentinelPersonaBridge] Taint guard blocked action "${actionName}" for @${persona.id}`, {
          sessionId,
          reason: err.message,
        });
        return {
          ok: false,
          blockedBy: 'taint_tracker',
          reason: err.message,
          violationReceiptId: `violation-taint-${Date.now()}`,
        };
      }
      throw err;
    }

    // 2. Tool Governance (ensures action is in persona.allowedTools if tool restrictions exist)
    if (persona.allowedTools && persona.allowedTools.length > 0) {
      const normalized = actionName.trim().toLowerCase();
      const isAllowed = persona.allowedTools.some((t) => t.toLowerCase() === normalized);
      if (!isAllowed) {
        const msg = `Tool "${actionName}" is not permitted for persona @${persona.id}. Allowed: [${persona.allowedTools.join(', ')}]`;
        logger.warn(`[SentinelPersonaBridge] ${msg}`);
        return {
          ok: false,
          blockedBy: 'tool_governance',
          reason: msg,
          violationReceiptId: `violation-tool-${Date.now()}`,
        };
      }
    }

    return { ok: true };
  }

  /**
   * Dispatches an outbound network request through the persona's egress proxy.
   */
  public async executePersonaEgress(
    persona: Persona,
    sessionId: string,
    url: string,
    init?: RequestInit,
  ): Promise<Response> {
    // Check taint before allowing egress
    this.taintTracker.assertActionPermitted(sessionId, 'external_http_post');

    const proxy = this.createPersonaEgressProxy(persona);
    return proxy.fetch(url, init);
  }
}
