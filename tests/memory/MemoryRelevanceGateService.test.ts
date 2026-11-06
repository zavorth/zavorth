import {
  MemoryRelevanceGateService,
  type MemoryProjectDirectoryPort,
} from '../../src/domain/memory/application/scope/MemoryRelevanceGateService.js';
import type { MemoryEvidencePort } from '../../src/domain/memory/application/scope/MemoryWriteScopeResolver.js';

const ANCHOR_API = 'project:p1/proj-api@anchor';
const ANCHOR_WEB = 'project:p1/proj-web@anchor';
const PROFILE = 'profile:p1@profile';

const API_ROOT = 'C:\\work\\api';
const WEB_ROOT = 'C:\\work\\web';

/** The two projects of the profile, as the authority over projects reports them. */
const directory = (projects: readonly { projectId: string; rootPath: string | null }[]): MemoryProjectDirectoryPort => ({
  projectsForProfile: jest.fn(async () => projects),
});

/**
 * The evidence: a text is bound to the project whose root it names. This is
 * exactly what the real evidence answers, and nothing else is invented here.
 */
const evidence = (overrides: Partial<MemoryEvidencePort> = {}): MemoryEvidencePort => ({
  boundEntitiesFor: jest.fn(async ({ projectRoot, text }) => {
    const root = String(projectRoot ?? '').trim();
    if (!root || !text.includes(root)) {
      return [];
    }
    return [{ id: `${root}\\src`, kind: 'structural' as const }];
  }),
  distinctAnchorsFor: jest.fn(async () => 0),
  ...overrides,
});

const decide = async (
  gate: MemoryRelevanceGateService,
  anchorScopeId: string,
  candidates: readonly { key: string; scopeId: string; text: string }[],
) => gate.decide({ anchorScopeId, candidates });

describe('The relevance gate of the read path (a fact of another project does not answer here)', () => {
  const twoProjects = directory([
    { projectId: 'proj-api', rootPath: API_ROOT },
    { projectId: 'proj-web', rootPath: WEB_ROOT },
  ]);

  it('keeps a fact of the shared profile that belongs to the other project out', async () => {
    const gate = new MemoryRelevanceGateService(twoProjects, evidence());

    const decisions = await decide(gate, ANCHOR_API, [
      { key: 'checkout', scopeId: PROFILE, text: 'checkout\nThe checkout lives in C:\\work\\web\\src\\checkout.ts' },
    ]);

    expect(decisions).toEqual([
      {
        key: 'checkout',
        scopeId: PROFILE,
        admitted: false,
        reason: 'bound-to-another-project',
      },
    ]);
  });

  it('serves that same fact to the project it belongs to', async () => {
    const gate = new MemoryRelevanceGateService(twoProjects, evidence());

    const decisions = await decide(gate, ANCHOR_WEB, [
      { key: 'deploy_window', scopeId: PROFILE, text: 'deploy_window\nThe web checkout lives in C:\\work\\web\\src\\checkout.ts' },
    ]);

    expect(decisions[0]).toEqual({
      key: 'deploy_window',
      scopeId: PROFILE,
      admitted: true,
      reason: 'relevant-to-anchor',
    });
  });

  it('serves a personal fact no project claims', async () => {
    const gate = new MemoryRelevanceGateService(twoProjects, evidence());

    const decisions = await decide(gate, ANCHOR_API, [
      { key: 'preference', scopeId: PROFILE, text: 'preference\nThe operator prefers dark mode' },
    ]);

    expect(decisions[0]).toEqual({
      key: 'preference',
      scopeId: PROFILE,
      admitted: true,
      reason: 'intrinsically-personal',
    });
  });

  it('serves a fact of the anchor whatever the other projects hold', async () => {
    const gate = new MemoryRelevanceGateService(twoProjects, evidence());

    const decisions = await decide(gate, ANCHOR_API, [
      { key: 'gateway', scopeId: ANCHOR_WEB, text: 'gateway\nThe web gateway retries three times' },
    ]);

    expect(decisions[0]).toEqual({
      key: 'gateway',
      scopeId: ANCHOR_WEB,
      admitted: false,
      reason: 'foreign-scope',
    });
  });

  it('serves everything when the authority over projects cannot be reached', async () => {
    const unreachable: MemoryProjectDirectoryPort = {
      projectsForProfile: jest.fn(async () => {
        throw new Error('the gateway is down');
      }),
    };
    const gate = new MemoryRelevanceGateService(unreachable, evidence());

    const decisions = await decide(gate, ANCHOR_API, [
      { key: 'deploy_window', scopeId: PROFILE, text: 'deploy_window\nThe API deploys from C:\\work\\api\\deploy.json' },
    ]);

    expect(decisions[0].admitted).toBe(true);
  });

  it('serves a fact the evidence cannot be asked about', async () => {
    const brokenEvidence: MemoryEvidencePort = {
      boundEntitiesFor: jest.fn(async () => {
        throw new Error('the graph is unreadable');
      }),
      distinctAnchorsFor: jest.fn(async () => 0),
    };
    const gate = new MemoryRelevanceGateService(twoProjects, brokenEvidence);

    const decisions = await decide(gate, ANCHOR_API, [
      { key: 'deploy_window', scopeId: PROFILE, text: 'deploy_window\nThe API deploys from C:\\work\\api\\deploy.json' },
    ]);

    expect(decisions[0]).toEqual({
      key: 'deploy_window',
      scopeId: PROFILE,
      admitted: true,
      reason: 'intrinsically-personal',
    });
  });

  it('serves a fact two projects claim: it belongs to the operator, not to one project', async () => {
    const gate = new MemoryRelevanceGateService(twoProjects, evidence());

    const decisions = await decide(gate, ANCHOR_API, [
      {
        key: 'shared_note',
        scopeId: PROFILE,
        text: 'shared_note\nC:\\work\\api and C:\\work\\web both ship on Friday',
      },
    ]);

    expect(decisions[0]).toEqual({
      key: 'shared_note',
      scopeId: PROFILE,
      admitted: true,
      reason: 'intrinsically-personal',
    });
  });

  it('keeps every candidate out of a read without a readable anchor', async () => {
    const gate = new MemoryRelevanceGateService(twoProjects, evidence());

    const decisions = await decide(gate, 'not-a-scope', [
      { key: 'gateway', scopeId: ANCHOR_API, text: 'gateway\nThe API gateway retries' },
    ]);

    expect(decisions[0]).toEqual({
      key: 'gateway',
      scopeId: ANCHOR_API,
      admitted: false,
      reason: 'foreign-scope',
    });
  });
});
