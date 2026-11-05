import {
  classifyMemoryWrite,
  PERSONAL_PROMOTION_CONFIDENCE,
  REUSE_PROMOTION_ANCHORS,
  type MemoryWriteEvidence,
} from '../../src/domain/memory/domain/scope/MemoryWriteEvidence.js';

const ANCHOR = 'project:p1/proj-api@anchor';
const PROFILE = 'profile:p1@profile';

const evidence = (overrides: Partial<MemoryWriteEvidence> = {}): MemoryWriteEvidence => ({
  anchorScopeId: ANCHOR,
  profileScopeId: PROFILE,
  projectBoundEntities: [],
  graphBoundEntities: [],
  classifierVerdict: null,
  distinctAnchorsOfReuse: 0,
  ...overrides,
});

describe('Memory write evidence (Fase 1.4 — the evidence decides the scope)', () => {
  it('keeps a fact bound to the project in the project', () => {
    const decision = classifyMemoryWrite(
      evidence({ projectBoundEntities: ['C:/work/api/src/server.ts'] }),
    );

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.level).toBe('anchor');
    expect(decision.reason).toBe('project-evidence');
  });

  it('keeps a fact the project graph reaches in the project', () => {
    const decision = classifyMemoryWrite(evidence({ graphBoundEntities: ['src/server.ts'] }));

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.reason).toBe('project-evidence');
  });

  it('never lets a personal verdict override project evidence', () => {
    const decision = classifyMemoryWrite(
      evidence({
        projectBoundEntities: ['C:/work/api/src/server.ts'],
        classifierVerdict: { level: 'profile', confidence: 0.99, reason: 'looks personal' },
      }),
    );

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.reason).toBe('project-evidence');
  });

  it('promotes to the profile when a confident classifier says so', () => {
    const decision = classifyMemoryWrite(
      evidence({
        classifierVerdict: { level: 'profile', confidence: PERSONAL_PROMOTION_CONFIDENCE, reason: 'about the operator' },
      }),
    );

    expect(decision.scopeId).toBe(PROFILE);
    expect(decision.level).toBe('profile');
    expect(decision.reason).toBe('classifier-personal');
  });

  it('keeps the write in the project when the classifier is not confident enough', () => {
    const decision = classifyMemoryWrite(
      evidence({
        classifierVerdict: { level: 'profile', confidence: PERSONAL_PROMOTION_CONFIDENCE - 0.01, reason: 'maybe personal' },
      }),
    );

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.reason).toBe('safe-default-anchor');
  });

  it('promotes a key the operator already uses in other projects', () => {
    const decision = classifyMemoryWrite(
      evidence({ distinctAnchorsOfReuse: REUSE_PROMOTION_ANCHORS }),
    );

    expect(decision.scopeId).toBe(PROFILE);
    expect(decision.reason).toBe('promotion-by-reuse');
  });

  it('keeps the write in the project without evidence', () => {
    const decision = classifyMemoryWrite(evidence());

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.level).toBe('anchor');
    expect(decision.reason).toBe('safe-default-anchor');
  });

  it('writes to the profile when the session has no project at all', () => {
    const decision = classifyMemoryWrite(
      evidence({ anchorScopeId: PROFILE, profileScopeId: PROFILE }),
    );

    expect(decision.scopeId).toBe(PROFILE);
    expect(decision.level).toBe('profile');
    expect(decision.reason).toBe('personal-anchor');
  });

  it('accepts a confident anchor verdict as an anchor', () => {
    const decision = classifyMemoryWrite(
      evidence({
        classifierVerdict: { level: 'anchor', confidence: 0.9, reason: 'about this project' },
      }),
    );

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.reason).toBe('classifier-anchor');
  });

  it('never loses the write because of an unusable confidence', () => {
    const decision = classifyMemoryWrite(
      evidence({
        classifierVerdict: { level: 'profile', confidence: Number.NaN, reason: 'broken' },
      }),
    );

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.level).toBe('anchor');
  });
});
