import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
} from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';

import type {
  IHarnessProbePort,
  IHarnessProposalPort,
} from '../HarnessReflectionPorts.js';
import type {
  HarnessCase,
  HarnessComponentRef,
  HarnessProposal,
  HarnessProbeOutcome,
} from '../types.js';

const PROPOSAL_SYSTEM_PROMPT = [
  'You improve one harness component of a governed agent runtime.',
  'You receive the current component text and a failing interaction case.',
  'Return ONLY compact JSON with the fields "revised_text" and "rationale".',
  '"revised_text" must be the complete replacement component text.',
  '"rationale" must state, in one short sentence, what you changed and why.',
  'Do not add commentary outside the JSON object.',
].join(' ');

/** Provider-agnostic proposal adapter — every ILlmProvider plugs in behind it. */
export class LlmHarnessProposalAdapter implements IHarnessProposalPort {
  constructor(private readonly provider: ILlmProvider) {}

  public async propose(input: {
    component: HarnessComponentRef;
    componentText: string;
    harnessCase: HarnessCase;
  }): Promise<HarnessProposal> {
    const messages: ChatMessage[] = [
      { role: 'system', content: PROPOSAL_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          `Component kind: ${input.component.kind}`,
          `Component id: ${input.component.id}`,
          'Current component text:',
          '<<<',
          input.componentText,
          '>>>',
          '',
          'Interaction case prompt:',
          '<<<',
          input.harnessCase.prompt,
          '>>>',
          '',
          'Case must include:', formatTerms(input.harnessCase.expectations.mustInclude),
          'Case must not include:', formatTerms(input.harnessCase.expectations.mustNotInclude),
          '',
          'Propose the smallest revision that makes the case pass.',
        ].join('\n'),
      },
    ];

    const response: LlmResponse = await this.provider.chat(messages, undefined, {
      temperature: 0.1,
      maxTokens: 4096,
    });
    const parsed = parseProposalJson(response.content ?? '');
    if (!parsed) {
      throw new Error('Harness proposal provider returned malformed JSON; refusing to apply an untrusted edit.');
    }
    return parsed;
  }
}

/** Provider-agnostic probe adapter: runs a case against one component text. */
export class LlmHarnessProbeAdapter implements IHarnessProbePort {
  constructor(private readonly provider: ILlmProvider) {}

  public async probe(input: {
    component: HarnessComponentRef;
    componentText: string;
    harnessCase: HarnessCase;
  }): Promise<HarnessProbeOutcome> {
    const messages: ChatMessage[] = [
      { role: 'system', content: input.componentText },
      { role: 'user', content: input.harnessCase.prompt },
    ];
    const response: LlmResponse = await this.provider.chat(messages, undefined, {
      temperature: 0.2,
      maxTokens: 2048,
    });
    const responseText = response.content ?? '';
    const failures = evaluateExpectations(responseText, input.harnessCase);
    return {
      passed: failures.length === 0,
      responseText,
      failures,
    };
  }
}

function formatTerms(terms: readonly string[]): string {
  return terms.length > 0 ? terms.map((term) => `"${term}"`).join(', ') : '(none)';
}

function evaluateExpectations(responseText: string, harnessCase: HarnessCase): readonly string[] {
  const failures: string[] = [];
  for (const term of harnessCase.expectations.mustInclude) {
    if (!responseText.includes(term)) {
      failures.push(`missing: ${term}`);
    }
  }
  for (const term of harnessCase.expectations.mustNotInclude) {
    if (responseText.includes(term)) {
      failures.push(`forbidden: ${term}`);
    }
  }
  return failures;
}

function parseProposalJson(raw: string): HarnessProposal | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw.slice(start, end + 1));
    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }
    const candidate = parsed as Record<string, unknown>;
    if (typeof candidate.revised_text !== 'string' || typeof candidate.rationale !== 'string') {
      return null;
    }
    const revisedText = candidate.revised_text.trim();
    const rationale = candidate.rationale.trim();
    if (!revisedText || !rationale) {
      return null;
    }
    return { revisedComponentText: revisedText, rationale };
  } catch {
    return null;
  }
}
