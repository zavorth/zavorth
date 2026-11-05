import {
  CognitiveScopeEvaluationService,
  type IScopeIntentClassifier,
} from '../../src/domain/memory/application/scope/CognitiveScopeEvaluationService.js';
import {
  createProjectScope,
  createProfileScope,
  canonicalScopeId,
} from '../../src/domain/memory/domain/scope/MemoryScope.js';
import type { SessionAnchorBinding } from '../../src/domain/memory/domain/scope/SessionAnchorResolver.js';

describe('CognitiveScopeEvaluationService (Fase 1.5 Dynamic Cognitive Scope & Anti-Drift)', () => {
  const projectScope = createProjectScope({
    profileId: 'coder',
    projectId: 'zavorth',
    label: 'zavorth',
  });

  const projectAnchor: SessionAnchorBinding = {
    scope: projectScope,
    source: 'session-project',
    canonicalScopeId: canonicalScopeId(projectScope),
  };

  const profileScope = createProfileScope({
    profileId: 'coder',
    label: 'coder (personal)',
  });

  const profileAnchor: SessionAnchorBinding = {
    scope: profileScope,
    source: 'profile-personal',
    canonicalScopeId: canonicalScopeId(profileScope),
  };

  it('keeps project scope when user discusses code or technical tasks', async () => {
    const service = new CognitiveScopeEvaluationService();
    const result = await service.evaluateTurnScope({
      message: 'Explain the package.json file and run unit tests for the monorepo',
      sessionAnchor: projectAnchor,
      profileId: 'coder',
    });

    expect(result.driftDetected).toBe(false);
    expect(result.source).toBe('session-anchor');
    expect(result.effectiveScope.identity.kind).toBe('project');
    expect(result.canonicalScopeId).toBe(projectAnchor.canonicalScopeId);
  });

  it('detects context drift and diverts to personal profile when user talks about personal life in project session', async () => {
    const service = new CognitiveScopeEvaluationService();
    const result = await service.evaluateTurnScope({
      message: 'Lembre-se de me avisar para comprar creatina e ir na academia às 18h',
      sessionAnchor: projectAnchor,
      profileId: 'coder',
    });

    expect(result.driftDetected).toBe(true);
    expect(result.source).toBe('semantic-drift-personal');
    expect(result.effectiveScope.identity.kind).toBe('profile');
    if (result.effectiveScope.identity.kind === 'profile') {
      expect(result.effectiveScope.identity.profileId).toBe('coder');
    }
    expect(result.canonicalScopeId).not.toBe(projectAnchor.canonicalScopeId);
  });

  it('retains personal profile scope when session is already personal', async () => {
    const service = new CognitiveScopeEvaluationService();
    const result = await service.evaluateTurnScope({
      message: 'Qual foi o filme que assistimos semana passada?',
      sessionAnchor: profileAnchor,
      profileId: 'coder',
    });

    expect(result.driftDetected).toBe(false);
    expect(result.source).toBe('session-anchor');
    expect(result.effectiveScope.identity.kind).toBe('profile');
  });

  it('supports custom pluggable classifiers via inversion of control', async () => {
    const customClassifier: IScopeIntentClassifier = {
      classify: async (msg: string) => {
        if (msg.includes('force-personal')) {
          return { intent: 'personal', confidence: 0.99, reason: 'Custom mock rule' };
        }
        return { intent: 'project', confidence: 0.95, reason: 'Custom mock rule' };
      },
    };

    const service = new CognitiveScopeEvaluationService({ classifier: customClassifier });

    const result1 = await service.evaluateTurnScope({
      message: 'Hello force-personal testing',
      sessionAnchor: projectAnchor,
      profileId: 'coder',
    });

    expect(result1.driftDetected).toBe(true);
    expect(result1.source).toBe('semantic-drift-personal');

    const result2 = await service.evaluateTurnScope({
      message: 'Regular message',
      sessionAnchor: projectAnchor,
      profileId: 'coder',
    });

    expect(result2.driftDetected).toBe(false);
    expect(result2.source).toBe('session-anchor');
  });

  it('safely degrades to session anchor if classifier throws an error', async () => {
    const faultyClassifier: IScopeIntentClassifier = {
      classify: async () => {
        throw new Error('LLM timeout or network error');
      },
    };

    const service = new CognitiveScopeEvaluationService({ classifier: faultyClassifier });
    const result = await service.evaluateTurnScope({
      message: 'Test message during failure',
      sessionAnchor: projectAnchor,
      profileId: 'coder',
    });

    expect(result.driftDetected).toBe(false);
    expect(result.source).toBe('session-anchor');
    expect(result.effectiveScope).toEqual(projectScope);
  });
});
