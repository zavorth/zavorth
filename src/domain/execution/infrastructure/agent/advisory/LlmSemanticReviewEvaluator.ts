import type { LlmRuntimeService } from '../../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { ChatMessage } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import type {
  DialecticDebate,
  DissentingOpinion,
  PeerReviewActionInput,
} from './PeerReviewContract.js';
import type { SemanticReviewEvaluator } from './PeerReviewAdvisoryService.js';
import { logger } from '../../../../../logger.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';

export type SemanticLlmRuntime = Pick<LlmRuntimeService, 'chatDetailed'>;

export class LlmSemanticReviewEvaluator implements SemanticReviewEvaluator {
  private readonly llmRuntime: SemanticLlmRuntime;

  constructor(llmRuntime: SemanticLlmRuntime) {
    this.llmRuntime = llmRuntime;
  }

  public async evaluateSecurityAndInvariants(
    input: PeerReviewActionInput,
  ): Promise<DissentingOpinion[] | null> {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: [
          'You are a Security & Architecture Invariant Reviewer.',
          'Analyze the following planned action and respond with a JSON array of dissenting opinions if risks exist.',
          'Schema per item: {"evaluatorId": string, "evaluatorName": string, "category": "security"|"architecture"|"performance", "argument": string, "severity": "low"|"medium"|"high"|"critical", "suggestedRemedy": string}.',
          'If no significant risk exists, respond with an empty JSON array: []. Output only valid JSON.',
        ].join(' '),
      },
      {
        role: 'user',
        content: `Action: toolName="${input.toolName}", pattern="${input.pattern}", risk="${input.risk || 'standard'}", intent="${input.intentDescription || 'unspecified'}"`,
      },
    ];

    try {
      const response = await this.llmRuntime.chatDetailed(messages, [], {
        telemetry: {
          surface: 'peer-review-advisory',
          runId: `review:eval:${Date.now()}`,
          traceId: `review:eval:${Date.now()}`,
          sessionId: null,
        },
      });

      const content = response.response.content?.trim() || '[]';
      const cleanJson = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = JSON.parse(cleanJson);
      if (Array.isArray(parsed)) {
        return parsed as DissentingOpinion[];
      }
      return null;
    } catch (err) {
      logger.debug(`LlmSemanticReviewEvaluator invariant evaluation failed: ${asErrorLike(err).message}`);
      return null;
    }
  }

  public async conductDialecticDebate(
    topic: string,
    thesisName = 'Implementation Champion',
    antithesisName = 'Security Evaluator',
  ): Promise<DialecticDebate | null> {
    const topicClean = String(topic || '').trim();
    if (!topicClean) {
      return null;
    }

    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: [
          'You are the Zavorth Dialectic Deliberation Engine.',
          'Conduct a real multi-perspective dialectic review between two personas: Thesis (implementation velocity, developer flow) and Antithesis (security invariants, boundary enforcement, regression risk).',
          'Output strictly valid JSON with this schema:',
          '{',
          '  "topic": string,',
          '  "thesis": { "personaId": string, "name": string, "position": string, "arguments": string[] },',
          '  "antithesis": { "personaId": string, "name": string, "position": string, "counterArguments": string[] },',
          '  "synthesis": { "consensusPoints": string[], "openRisks": string[], "actionableRecommendation": string }',
          '}',
        ].join('\n'),
      },
      {
        role: 'user',
        content: `Topic for dialectic debate: "${topicClean}"\nThesis persona: "${thesisName}"\nAntithesis persona: "${antithesisName}"`,
      },
    ];

    try {
      const response = await this.llmRuntime.chatDetailed(messages, [], {
        telemetry: {
          surface: 'peer-review-debate',
          runId: `debate:${Date.now()}`,
          traceId: `debate:${Date.now()}`,
          sessionId: null,
        },
      });

      const content = response.response.content?.trim() || '';
      if (!content) {
        return null;
      }

      const cleanJson = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const parsed = JSON.parse(cleanJson) as DialecticDebate;

      if (parsed && parsed.thesis && parsed.antithesis && parsed.synthesis) {
        return {
          ...parsed,
          mode: 'llm_semantic',
        };
      }

      return null;
    } catch (err) {
      logger.debug(`LlmSemanticReviewEvaluator debate failed: ${asErrorLike(err).message}`);
      return null;
    }
  }
}
