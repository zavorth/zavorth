import { MemoryScopeProvider } from '../../src/domain/memory/application/scope/MemoryScopeProvider.js';
import {
  MemoryScopeResolver,
  type ProjectFactsPort,
} from '../../src/domain/memory/application/scope/MemoryScopeResolver.js';
import {
  MemoryWriteScopeResolver,
  type MemoryEvidencePort,
} from '../../src/domain/memory/application/scope/MemoryWriteScopeResolver.js';

const PROJECT_ROOT = 'C:\\work\\api';
const ANCHOR_SCOPE = 'project:p1/proj-active@anchor';
const PROFILE_SCOPE = 'profile:p1@profile';

const factsPort = (overrides: Partial<ProjectFactsPort> = {}): ProjectFactsPort => ({
  projectForCwd: async () => null,
  activeProjectForProfile: async () => 'proj-active',
  projectRootFor: async () => PROJECT_ROOT,
  ...overrides,
});

const evidencePort = (overrides: Partial<MemoryEvidencePort> = {}): MemoryEvidencePort => ({
  boundEntitiesFor: async () => [],
  distinctAnchorsFor: async () => 0,
  ...overrides,
});

const provider = (evidence: Partial<MemoryEvidencePort> = {}) =>
  new MemoryScopeProvider(
    new MemoryScopeResolver({ projectFacts: factsPort() }),
    'p1',
    new MemoryWriteScopeResolver(evidencePort(evidence)),
  );

describe('MemoryScopeProvider (Fase 1.4 — the write scope follows the evidence)', () => {
  it('keeps a fact bound to the project in the project', async () => {
    const scopeId = await provider({
      boundEntitiesFor: async () => [{ id: 'C:\\work\\api\\src\\server.ts', kind: 'structural' }],
    }).writeScopeIdFor({ userId: 'u1', key: 'deploy_window', value: 'on sunday' });

    expect(scopeId).toBe(ANCHOR_SCOPE);
  });

  it('promotes a fact the operator reuses across projects to the profile', async () => {
    const scopeId = await provider({
      distinctAnchorsFor: async () => 2,
    }).writeScopeIdFor({ userId: 'u1', key: 'deploy_window', value: 'on sunday' });

    expect(scopeId).toBe(PROFILE_SCOPE);
  });

  it('promotes a fact a confident classifier calls personal', async () => {
    const scopeId = await provider({
      classify: async () => ({ level: 'profile', confidence: 0.95, reason: 'about the operator' }),
    }).writeScopeIdFor({ userId: 'u1', key: 'language', value: 'portuguese' });

    expect(scopeId).toBe(PROFILE_SCOPE);
  });

  it('keeps the write in the project when nothing proves otherwise', async () => {
    const scopeId = await provider().writeScopeIdFor({
      userId: 'u1',
      key: 'deploy_window',
      value: 'on sunday',
    });

    expect(scopeId).toBe(ANCHOR_SCOPE);
  });

  it('gives the evidence the root of the project', async () => {
    const boundEntitiesFor = jest.fn(async () => []);
    await provider({ boundEntitiesFor }).writeScopeIdFor({
      userId: 'u1',
      key: 'deploy_window',
      value: 'on sunday',
    });

    expect(boundEntitiesFor).toHaveBeenCalledWith({
      scopeId: ANCHOR_SCOPE,
      projectRoot: PROJECT_ROOT,
      text: 'deploy_window\non sunday',
    });
  });

  it('falls back to the anchor when no write resolver is wired', async () => {
    const withoutResolver = new MemoryScopeProvider(
      new MemoryScopeResolver({ projectFacts: factsPort() }),
      'p1',
    );

    const scopeId = await withoutResolver.writeScopeIdFor({
      userId: 'u1',
      key: 'deploy_window',
      value: 'on sunday',
    });

    expect(scopeId).toBe(ANCHOR_SCOPE);
  });

  it('writes to the profile when the session has no project', async () => {
    const withoutProject = new MemoryScopeProvider(
      new MemoryScopeResolver({
        projectFacts: factsPort({ activeProjectForProfile: async () => null }),
      }),
      'p1',
      new MemoryWriteScopeResolver(evidencePort()),
    );

    const scopeId = await withoutProject.writeScopeIdFor({
      userId: 'u1',
      key: 'deploy_window',
      value: 'on sunday',
    });

    expect(scopeId).toBe(PROFILE_SCOPE);
  });
});
