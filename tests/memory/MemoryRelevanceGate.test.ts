import {
  decideMemoryRelevance,
} from '../../src/domain/memory/domain/scope/MemoryRelevanceGate.js';

const ANCHOR_API = 'project:p1/proj-api@anchor';
const ANCHOR_WEB = 'project:p1/proj-web@anchor';
const PROFILE = 'profile:p1@profile';

const decide = (overrides: {
  factScopeId: string;
  anchorScopeId?: string;
  sharedScopeId?: string | null;
  ownerProjectId?: string | null;
  anchorProjectId?: string | null;
}) =>
  decideMemoryRelevance({
    anchorScopeId: ANCHOR_API,
    sharedScopeId: PROFILE,
    ownerProjectId: null,
    anchorProjectId: 'proj-api',
    ...overrides,
  });

describe('The relevance gate (the shared profile answers only its own)', () => {
  it('serves a fact of the anchor, because it is the fact of this project', () => {
    expect(decide({ factScopeId: ANCHOR_API })).toEqual({
      admitted: true,
      reason: 'own-anchor',
    });
  });

  it('serves a personal fact no project claims', () => {
    expect(decide({ factScopeId: PROFILE })).toEqual({
      admitted: true,
      reason: 'intrinsically-personal',
    });
  });

  it('serves a fact of the shared profile that belongs to the anchor project', () => {
    expect(decide({ factScopeId: PROFILE, ownerProjectId: 'proj-api' })).toEqual({
      admitted: true,
      reason: 'relevant-to-anchor',
    });
  });

  it('keeps out a fact of the shared profile that belongs to another project', () => {
    expect(decide({ factScopeId: PROFILE, ownerProjectId: 'proj-web' })).toEqual({
      admitted: false,
      reason: 'bound-to-another-project',
    });
  });

  it('keeps out a fact of a scope the read may not touch', () => {
    expect(decide({ factScopeId: ANCHOR_WEB })).toEqual({
      admitted: false,
      reason: 'foreign-scope',
    });
  });

  it('keeps out another project fact when the anchor has no project to compare', () => {
    expect(
      decide({
        factScopeId: PROFILE,
        anchorScopeId: 'repo:p1/signature-1@anchor',
        anchorProjectId: null,
        ownerProjectId: 'proj-web',
      }),
    ).toEqual({
      admitted: false,
      reason: 'bound-to-another-project',
    });
  });

  it('keeps everything out of a read that has no shared scope at all', () => {
    expect(decide({ factScopeId: PROFILE, sharedScopeId: null })).toEqual({
      admitted: false,
      reason: 'foreign-scope',
    });
  });
});
