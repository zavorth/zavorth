import {
  MemoryWriteScopeResolver,
  type MemoryEvidencePort,
} from '../../src/domain/memory/application/scope/MemoryWriteScopeResolver.js';

const ANCHOR = 'project:p1/proj-api@anchor';
const PROFILE = 'profile:p1@profile';

const input = {
  userId: 'u1',
  key: 'deploy_window',
  value: 'Deploys happen on Sunday morning',
  category: 'general',
  anchorScopeId: ANCHOR,
  profileScopeId: PROFILE,
  projectRoot: 'C:\\work\\api',
};

const evidencePort = (overrides: Partial<MemoryEvidencePort> = {}): MemoryEvidencePort => ({
  boundEntitiesFor: jest.fn(async () => []),
  distinctAnchorsFor: jest.fn(async () => 0),
  ...overrides,
});

describe('Memory write scope resolution (Fase 1.4 — evidence before scope)', () => {
  it('keeps the write in the project when the evidence binds it to the project', async () => {
    const resolver = new MemoryWriteScopeResolver(
      evidencePort({
        boundEntitiesFor: jest.fn(async () => [{ id: 'C:\\work\\api\\src\\server.ts', kind: 'structural' }]),
      }),
    );

    const decision = await resolver.resolve(input);

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.reason).toBe('project-evidence');
  });

  it('promotes the write to the profile when the classifier is confident', async () => {
    const resolver = new MemoryWriteScopeResolver(
      evidencePort({
        classify: jest.fn(async () => ({ level: 'profile' as const, confidence: 0.95, reason: 'about the operator' })),
      }),
    );

    const decision = await resolver.resolve(input);

    expect(decision.scopeId).toBe(PROFILE);
    expect(decision.reason).toBe('classifier-personal');
  });

  it('promotes the write to the profile when the key is used in other projects', async () => {
    const resolver = new MemoryWriteScopeResolver(
      evidencePort({ distinctAnchorsFor: jest.fn(async () => 2) }),
    );

    const decision = await resolver.resolve(input);

    expect(decision.scopeId).toBe(PROFILE);
    expect(decision.reason).toBe('promotion-by-reuse');
  });

  it('keeps the write in the project when the evidence source fails', async () => {
    const resolver = new MemoryWriteScopeResolver(
      evidencePort({
        boundEntitiesFor: jest.fn(async () => {
          throw new Error('graph offline');
        }),
        distinctAnchorsFor: jest.fn(async () => {
          throw new Error('database offline');
        }),
        classify: jest.fn(async () => {
          throw new Error('classifier offline');
        }),
      }),
    );

    const decision = await resolver.resolve(input);

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.reason).toBe('safe-default-anchor');
  });

  it('keeps the write in the project when no evidence source is wired', async () => {
    const resolver = new MemoryWriteScopeResolver();

    const decision = await resolver.resolve(input);

    expect(decision.scopeId).toBe(ANCHOR);
    expect(decision.reason).toBe('safe-default-anchor');
  });

  it('gives the evidence the text of the write', async () => {
    const boundEntitiesFor = jest.fn(async () => []);
    const resolver = new MemoryWriteScopeResolver(evidencePort({ boundEntitiesFor }));

    await resolver.resolve(input);

    expect(boundEntitiesFor).toHaveBeenCalledWith({
      scopeId: ANCHOR,
      projectRoot: 'C:\\work\\api',
      text: `${input.key}\n${input.value}`,
    });
  });

  it('writes to the profile when the session has no project', async () => {
    const resolver = new MemoryWriteScopeResolver(evidencePort());

    const decision = await resolver.resolve({
      ...input,
      anchorScopeId: PROFILE,
    });

    expect(decision.scopeId).toBe(PROFILE);
    expect(decision.reason).toBe('personal-anchor');
  });
});
