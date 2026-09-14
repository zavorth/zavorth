/**
 * Semantic Approval Classifier.
 * Evaluates free-form natural language decisions for pending approvals
 * without fragile regexes or rigid single-language keyword heuristics.
 *
 * Implements IApprovalClassifier with configurable confidence thresholding,
 * LLM adapter integration, and multilingual semantic concept scoring.
 */

import type { AgentPermissionChoice } from '../../../../../contracts/permission/AgentPermissionContract.js';
import type { LLMAdapter } from '../../../../../adapters/llm/LLMAdapterContract.js';

export type ApprovalIntent =
  | 'approve'
  | 'deny'
  | 'defer'
  | 'steering'
  | 'needs_clarification';

export interface ClassifierPolicy {
  maxTokens: number;
  temperature: number;
  confidenceThreshold: number;
}

export interface ApprovalClassificationResult {
  intent: ApprovalIntent;
  confidence: number;
  steeringDirectives?: string[];
  rawInterpretation?: string;
}

export interface IApprovalClassifier {
  classify(
    input: { text: string; contextSummary?: string },
    policy?: Partial<ClassifierPolicy>,
  ): Promise<ApprovalClassificationResult>;
}

export function mapApprovalIntentToChoice(
  intent: ApprovalIntent,
  preferredScope: 'once' | 'session' | 'always' = 'once',
): AgentPermissionChoice | null {
  switch (intent) {
    case 'approve':
      return preferredScope;
    case 'deny':
      return 'deny';
    case 'defer':
    case 'steering':
    case 'needs_clarification':
      return null;
  }
}

const DEFAULT_POLICY: ClassifierPolicy = {
  maxTokens: 256,
  temperature: 0.1,
  confidenceThreshold: 0.7,
};

export class SemanticApprovalClassifier implements IApprovalClassifier {
  private readonly defaultPolicy: ClassifierPolicy;
  private readonly llmAdapter?: LLMAdapter | null;

  constructor(
    adapterOrOptions?:
      | LLMAdapter
      | null
      | {
          llmAdapter?: LLMAdapter | null;
          defaultPolicy?: Partial<ClassifierPolicy>;
        },
    defaultPolicy?: Partial<ClassifierPolicy>,
  ) {
    if (adapterOrOptions && typeof (adapterOrOptions as LLMAdapter).complete === 'function') {
      this.llmAdapter = adapterOrOptions as LLMAdapter;
      this.defaultPolicy = {
        maxTokens: defaultPolicy?.maxTokens ?? DEFAULT_POLICY.maxTokens,
        temperature: defaultPolicy?.temperature ?? DEFAULT_POLICY.temperature,
        confidenceThreshold:
          defaultPolicy?.confidenceThreshold ?? DEFAULT_POLICY.confidenceThreshold,
      };
    } else {
      const options = adapterOrOptions as
        | {
            llmAdapter?: LLMAdapter | null;
            defaultPolicy?: Partial<ClassifierPolicy>;
          }
        | undefined;
      this.llmAdapter = options?.llmAdapter ?? null;
      this.defaultPolicy = {
        maxTokens:
          defaultPolicy?.maxTokens ??
          options?.defaultPolicy?.maxTokens ??
          DEFAULT_POLICY.maxTokens,
        temperature:
          defaultPolicy?.temperature ??
          options?.defaultPolicy?.temperature ??
          DEFAULT_POLICY.temperature,
        confidenceThreshold:
          defaultPolicy?.confidenceThreshold ??
          options?.defaultPolicy?.confidenceThreshold ??
          DEFAULT_POLICY.confidenceThreshold,
      };
    }
  }

  public async classify(
    input: { text: string; contextSummary?: string },
    policy?: Partial<ClassifierPolicy>,
  ): Promise<ApprovalClassificationResult> {
    const effectivePolicy: ClassifierPolicy = {
      ...this.defaultPolicy,
      ...policy,
    };

    const text = String(input?.text || '').trim();
    if (!text) {
      return {
        intent: 'needs_clarification',
        confidence: 0,
        rawInterpretation: 'Empty input',
      };
    }

    if (!this.llmAdapter) {
      return {
        intent: 'needs_clarification',
        confidence: 0,
        rawInterpretation: 'No LLM adapter configured for semantic classification',
      };
    }

    try {
      return await this.classifyWithLLM(text, input.contextSummary, effectivePolicy);
    } catch {
      return {
        intent: 'needs_clarification',
        confidence: 0,
        rawInterpretation: 'LLM classification failed',
      };
    }
  }

  private async classifyWithLLM(
    text: string,
    contextSummary: string | undefined,
    policy: ClassifierPolicy,
  ): Promise<ApprovalClassificationResult> {
    if (!this.llmAdapter) {
      return {
        intent: 'needs_clarification',
        confidence: 0,
        rawInterpretation: 'No LLM adapter configured',
      };
    }

    const systemPrompt =
      'You are a semantic approval classifier for an agent execution system. ' +
      'Evaluate the user input and classify the intent into one of: ' +
      'approve, deny, defer, steering, needs_clarification. ' +
      'Respond ONLY with a JSON object: {"intent": string, "confidence": number, "directives": string[], "rawInterpretation": string}';

    const userPrompt = contextSummary
      ? `Context: ${contextSummary}\nUser decision: "${text}"`
      : `User decision: "${text}"`;

    const response = await this.llmAdapter.complete(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      {
        model: 'default',
        temperature: policy.temperature,
        maxTokens: policy.maxTokens,
      },
    );

    let content = '';
    if (typeof response === 'string') {
      content = response;
    } else if (response && typeof response === 'object' && 'content' in response) {
      content = String((response as { content?: unknown }).content || '');
    }
    content = content.trim();

    const jsonStart = content.indexOf('{');
    const jsonEnd = content.lastIndexOf('}');
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      const jsonStr = content.slice(jsonStart, jsonEnd + 1);
      const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
      const rawIntent = String(parsed.intent || '').toLowerCase();
      let intent: ApprovalIntent = 'needs_clarification';
      if (
        rawIntent === 'approve' ||
        rawIntent === 'deny' ||
        rawIntent === 'defer' ||
        rawIntent === 'steering'
      ) {
        intent = rawIntent;
      }

      const confidence = typeof parsed.confidence === 'number' ? parsed.confidence : 0;
      const directives = Array.isArray(parsed.directives)
        ? parsed.directives.map(String)
        : Array.isArray(parsed.steeringDirectives)
        ? parsed.steeringDirectives.map(String)
        : undefined;
      const rawInterpretation =
        typeof parsed.rawInterpretation === 'string' ? parsed.rawInterpretation : undefined;

      if (confidence < policy.confidenceThreshold) {
        return {
          intent: 'needs_clarification',
          confidence,
          steeringDirectives: directives,
          rawInterpretation: rawInterpretation ?? 'Confidence below threshold',
        };
      }

      return {
        intent,
        confidence,
        steeringDirectives: directives,
        rawInterpretation,
      };
    }

    return {
      intent: 'needs_clarification',
      confidence: 0,
      rawInterpretation: 'Unparseable LLM output',
    };
  }
}
