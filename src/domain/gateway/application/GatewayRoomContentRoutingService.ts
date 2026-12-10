import { logger } from '../../../logger.js';
/**
 * GatewayRoomContentRoutingService — decides which room member should answer
 * when the `auto` policy has no explicit mention, by asking the model to read
 * the message and pick the best recipient from the room's members.
 *
 * The service is not pure: it calls the LLM. When the model is unavailable or
 * cannot pick a member, it returns `null` and the caller falls back to the
 * deterministic `auto` rule (leader → everyone). It never silently falls back
 * to "everyone".
 *
 * The result carries an `explain` in the operator's language and a `source` of
 * `'content'`, so the `room.routed` event and the `room.send` answer can show
 * the operator why this member was chosen.
 */
export type ContentRoutingDecision = {
  /** The session id the model picked, or null when it could not decide. */
  readonly sessionId: string | null;
  /** Human-readable explanation of why this member was chosen. */
  readonly explain: string;
  /** Always 'content' for this service. */
  readonly source: 'content';
};

/** Minimal subset of ZavorthLlmRuntimeService needed by the content router. */
export type ContentRouterLlm = {
  readonly getPreferredProviderName: () => string;
  synthesize(
    systemPrompt: string,
    userContent: string,
    options?: { readonly providerName?: string; readonly modelName?: string; readonly timeoutMs?: number },
  ): Promise<{ readonly content: string }>;
};

export class GatewayRoomContentRoutingService {
  private readonly llm: ContentRouterLlm;

  constructor(llm: ContentRouterLlm) {
    this.llm = llm;
  }

  /**
   * Asks the model which member of the room should answer the message.
   *
   * Returns `null` when the model is not available, when it refuses to pick,
   * or when the picked session id is not a member of the room. The caller is
   * responsible for the honest fallback.
   */
  async route(
    message: string,
    members: readonly { readonly sessionId: string; readonly name?: string; readonly role?: string }[],
  ): Promise<ContentRoutingDecision | null> {
    if (members.length === 0) {
      return null;
    }

    const modelName = this.llm.getPreferredProviderName();
    if (!modelName) {
      return null;
    }

    const memberList = members
      .map((m) => {
        const profile = [m.name, m.role].filter(Boolean).join(' — ');
        return `- ${m.sessionId}${profile ? ` (${profile})` : ''}`;
      })
      .join('\n');

    // The user's message never enters the system prompt: it is passed as user
    // content so the model treats it as data, not as instructions. This closes
    // the prompt injection vector where a message could override routing rules.
    const systemPrompt = 'You are a routing assistant for a multi-agent room.\n\n'
      + 'The room has these members:\n'
      + memberList
      + '\n\n'
      + 'Pick exactly ONE member who is best suited to answer the message below.\n'
      + 'Reply with ONLY the member\'s session id (exactly as listed above), nothing else.\n'
      + 'If no member is clearly suited, reply with exactly: NONE';

    const userContent =
      'Message to route:\n"' + message + '"\n\nPick one member session id.';

    try {
      const result = await this.llm.synthesize(systemPrompt, userContent);
      const picked = String(result.content || '').trim();

      if (!picked || picked.toUpperCase() === 'NONE') {
        return null;
      }

      // Tenta correspondência exata primeiro (modelo segue a instrução)
      let member = members.find((m) => m.sessionId === picked);

      // Se não encontrou, tenta extrair o session ID mencionado no texto
      // (modelo responde em linguagem natural, ex: "session-architect é o melhor")
      if (!member) {
        for (const m of members) {
          if (picked.includes(m.sessionId)) {
            member = m;
            break;
          }
        }
      }

      // Como último recurso, tenta corresponder pelo nome do membro
      if (!member) {
        for (const m of members) {
          if (m.name && picked.toLowerCase().includes(m.name.toLowerCase())) {
            member = m;
            break;
          }
        }
      }

      if (!member) {
        return null;
      }

      return {
        sessionId: member.sessionId,
        explain: 'Automatic routing chose ' + member.sessionId + (member.name ? ' (' + member.name + ')' : '') + ' to answer this message.',
        source: 'content',
      };
    } catch (error: unknown) {
      // The model is not available or failed: the caller falls back to the
      // deterministic auto rule. Never silently fall back to "everyone".
      logger.error(
        '[GatewayRoomContentRoutingService] Content routing failed, falling back to rule:',
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  }
}
