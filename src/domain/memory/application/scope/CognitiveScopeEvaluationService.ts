import {
  MemoryScope,
  createProfileScope,
  canonicalScopeId,
} from '../../domain/scope/MemoryScope.js';
import type { SessionAnchorBinding } from '../../domain/scope/SessionAnchorResolver.js';
import { logger } from '../../../../logger.js';

export type CognitiveScopeIntent = 'project' | 'personal' | 'neutral';

export interface ScopeIntentClassification {
  intent: CognitiveScopeIntent;
  confidence: number;
  reason?: string;
}

export interface IScopeIntentClassifier {
  classify(message: string): Promise<ScopeIntentClassification>;
}

export type CognitiveScopeEvaluationResult = {
  effectiveScope: MemoryScope;
  canonicalScopeId: string;
  source: 'session-anchor' | 'semantic-drift-personal' | 'semantic-project';
  driftDetected: boolean;
  reason: string;
};

export interface CognitiveScopeEvaluationInput {
  message: string;
  sessionAnchor: SessionAnchorBinding;
  profileId: string;
}

export interface CognitiveScopeEvaluatorOptions {
  classifier?: IScopeIntentClassifier | null;
}

export class DefaultSemanticScopeClassifier implements IScopeIntentClassifier {
  public async classify(message: string): Promise<ScopeIntentClassification> {
    const text = String(message || '').trim().toLowerCase();
    if (!text || text.length < 3) {
      return { intent: 'neutral', confidence: 1.0, reason: 'Short or empty utterance' };
    }

    const technicalPatterns = [
      'test', 'build', 'commit', 'git', 'repo', 'bug', 'code', 'function',
      'refactor', 'terminal', 'compile', 'package.json', 'import', 'export',
      'component', 'interface', 'class', 'branch', 'pull request', 'debug',
      'código', 'teste', 'repositório', 'função', 'compilar', 'dependência',
    ];

    const personalPatterns = [
      'creatine', 'gym', 'workout', 'diet', 'lunch', 'dinner', 'breakfast',
      'medication', 'doctor', 'reminder', 'movie', 'song', 'family', 'vacation',
      'personal', 'creatina', 'academia', 'treino', 'almoço', 'jantar', 'remédio',
      'médico', 'lembrete', 'filme', 'viagem', 'aniversário', 'rotina',
    ];

    const hasTechnical = technicalPatterns.some((p) => text.includes(p));
    const hasPersonal = personalPatterns.some((p) => text.includes(p));

    if (hasPersonal && !hasTechnical) {
      return {
        intent: 'personal',
        confidence: 0.9,
        reason: 'Semantic evaluation classified message as personal domain life/wellness.',
      };
    }

    if (hasTechnical && !hasPersonal) {
      return {
        intent: 'project',
        confidence: 0.9,
        reason: 'Semantic evaluation classified message as technical repository/codebase domain.',
      };
    }

    return {
      intent: 'neutral',
      confidence: 0.7,
      reason: 'General conversational turn following active session anchor context.',
    };
  }
}

export class CognitiveScopeEvaluationService {
  private readonly classifier: IScopeIntentClassifier;

  constructor(options: CognitiveScopeEvaluatorOptions = {}) {
    this.classifier = options.classifier ?? new DefaultSemanticScopeClassifier();
  }

  public async evaluateTurnScope(
    input: CognitiveScopeEvaluationInput,
  ): Promise<CognitiveScopeEvaluationResult> {
    const { message, sessionAnchor, profileId } = input;
    const baseScope = sessionAnchor.scope;

    try {
      const classification = await this.classifier.classify(message);

      // Context Drift check: if session is anchored to project/repo but turn is personal
      const isProjectAnchored =
        baseScope.identity.kind === 'project' ||
        baseScope.identity.kind === 'repository' ||
        baseScope.identity.kind === 'path';

      if (isProjectAnchored && classification.intent === 'personal' && classification.confidence >= 0.75) {
        const personalScope = createProfileScope({
          profileId,
          label: `${profileId} (personal - diverted from drift)`,
        });

        logger.info(
          `[CognitiveScopeEvaluation] Context drift detected in session ${sessionAnchor.source}. Diverting turn memory write to personal profile. Reason: ${classification.reason}`,
        );

        return {
          effectiveScope: personalScope,
          canonicalScopeId: canonicalScopeId(personalScope),
          source: 'semantic-drift-personal',
          driftDetected: true,
          reason: classification.reason || 'Diverted to personal scope due to detected context drift.',
        };
      }

      return {
        effectiveScope: baseScope,
        canonicalScopeId: sessionAnchor.canonicalScopeId,
        source: 'session-anchor',
        driftDetected: false,
        reason: classification.reason || 'Turn adheres to active session anchor.',
      };
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      logger.warn(
        `[CognitiveScopeEvaluation] Classifier evaluation failed (${errorMsg}). Falling back safely to session anchor.`,
      );
      return {
        effectiveScope: baseScope,
        canonicalScopeId: sessionAnchor.canonicalScopeId,
        source: 'session-anchor',
        driftDetected: false,
        reason: 'Evaluation error safe fallback to active session anchor.',
      };
    }
  }
}
