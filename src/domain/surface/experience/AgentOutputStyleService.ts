export type OutputStyleId =
  | 'concise'
  | 'explanatory'
  | 'learning'
  | 'code_only'
  | 'executive'
  | 'custom';

export interface OutputStyleDefinition {
  readonly id: OutputStyleId;
  readonly name: string;
  readonly description: string;
  readonly promptGuidance: string;
}

export const OUTPUT_STYLES: readonly OutputStyleDefinition[] = [
  {
    id: 'concise',
    name: 'Concise & Direct',
    description: 'High-density responses with bullet points, direct facts, and zero filler prose.',
    promptGuidance:
      'Format output concisely: prefer short sentences, bulleted lists, omit conversational greetings and filler, and focus strictly on actionable code and facts.',
  },
  {
    id: 'explanatory',
    name: 'Explanatory & Architectural',
    description: 'Thorough breakdowns explaining the "why", trade-offs, and structural design choices.',
    promptGuidance:
      'Provide comprehensive architectural context: explain the reasoning, system trade-offs, underlying mechanics, and structural implications of the solution.',
  },
  {
    id: 'learning',
    name: 'Socratic & Educational',
    description: 'Interactive teaching persona guiding the operator through principles and questions.',
    promptGuidance:
      'Adopt an educational persona: guide the operator step-by-step, explain underlying concepts simply, and pose insightful questions to verify understanding.',
  },
  {
    id: 'code_only',
    name: 'Code-First / Diff Pure',
    description: 'Clean executable code blocks and diffs with strictly minimal prose commentary.',
    promptGuidance:
      'Deliver code-centric output: provide complete, working code blocks or diffs immediately. Keep explanations to at most one or two brief lines.',
  },
  {
    id: 'executive',
    name: 'Executive & Strategic',
    description: 'Strategic summaries highlighting status, operational risks, and key decisions.',
    promptGuidance:
      'Structure output as an executive summary: start with high-level outcome, highlight operational risks and metrics, and end with clear decision recommendations.',
  },
];

export class AgentOutputStyleService {
  private globalStyle: OutputStyleId = 'concise';
  private customPrompt = '';
  private readonly sessionStyles: Map<string, { style: OutputStyleId; customPrompt?: string }> = new Map();

  public listAvailableStyles(): readonly OutputStyleDefinition[] {
    return OUTPUT_STYLES;
  }

  public getStyle(styleId: OutputStyleId): OutputStyleDefinition {
    const found = OUTPUT_STYLES.find((s) => s.id === styleId);
    if (!found) {
      if (styleId === 'custom') {
        return {
          id: 'custom',
          name: 'Custom User Prompt',
          description: 'User-specified prompt guidelines.',
          promptGuidance: this.customPrompt || 'Follow user custom output instructions.',
        };
      }
      return OUTPUT_STYLES[0]; // fallback concise
    }
    return found;
  }

  public getActiveStyle(sessionId?: string): OutputStyleDefinition {
    if (sessionId && this.sessionStyles.has(sessionId)) {
      const sessionEntry = this.sessionStyles.get(sessionId)!;
      if (sessionEntry.style === 'custom') {
        return {
          id: 'custom',
          name: 'Custom User Prompt',
          description: 'Session custom prompt guidelines.',
          promptGuidance: sessionEntry.customPrompt || 'Follow user custom output instructions.',
        };
      }
      return this.getStyle(sessionEntry.style);
    }
    return this.getStyle(this.globalStyle);
  }

  public setActiveStyle(
    styleId: OutputStyleId,
    sessionId?: string,
    customPrompt?: string,
  ): OutputStyleDefinition {
    if (styleId === 'custom' && customPrompt) {
      this.customPrompt = customPrompt;
    }

    if (sessionId) {
      this.sessionStyles.set(sessionId, { style: styleId, customPrompt });
    } else {
      this.globalStyle = styleId;
    }

    return this.getActiveStyle(sessionId);
  }

  public buildSystemPromptInjection(sessionId?: string): string {
    const active = this.getActiveStyle(sessionId);
    return `[COMMUNICATION STYLE INSTRUCTION: ${active.name.toUpperCase()}]\n${active.promptGuidance}`;
  }
}

let globalOutputStyleServiceInstance: AgentOutputStyleService | null = null;

export function getGlobalAgentOutputStyleService(): AgentOutputStyleService {
  if (!globalOutputStyleServiceInstance) {
    globalOutputStyleServiceInstance = new AgentOutputStyleService();
  }
  return globalOutputStyleServiceInstance;
}
