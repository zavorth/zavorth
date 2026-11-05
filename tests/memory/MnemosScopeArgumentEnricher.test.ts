import {
  MnemosScopeArgumentEnricher,
  type MnemosScopePort,
} from '../../src/domain/memory/application/scope/MnemosScopeArgumentEnricher.js';

const ANCHOR = 'project:p1/proj-api@anchor';
const PROFILE = 'profile:p1@profile';

const scopePort = (overrides: Partial<MnemosScopePort> = {}): MnemosScopePort => ({
  currentActorId: () => 'u1',
  recallScopeIds: async () => [ANCHOR, PROFILE],
  writeScopeIdFor: async () => ANCHOR,
  ...overrides,
});

describe('Mnemos scope injection (Fase 1.5 — the vault is scoped)', () => {
  it('gives a read the scopes of the ladder', async () => {
    const enricher = new MnemosScopeArgumentEnricher(scopePort());

    const args = await enricher.enrich({
      serverId: 'mnemos',
      toolName: 'search_memory',
      args: { query: 'deploy window' },
    });

    expect(args).toEqual({ query: 'deploy window', scope_ids: [ANCHOR, PROFILE] });
  });

  it('gives the vault status the scopes of the ladder', async () => {
    const enricher = new MnemosScopeArgumentEnricher(scopePort());

    const args = await enricher.enrich({
      serverId: 'mnemos',
      toolName: 'vault_status',
      args: {},
    });

    expect(args.scope_ids).toEqual([ANCHOR, PROFILE]);
  });

  it('gives a write the scope the evidence points to', async () => {
    const writeScopeIdFor = jest.fn(async () => ANCHOR);
    const enricher = new MnemosScopeArgumentEnricher(scopePort({ writeScopeIdFor }));

    const args = await enricher.enrich({
      serverId: 'mnemos',
      toolName: 'index_file',
      args: { file_path: 'C:\\work\\api\\notes.md' },
    });

    expect(args.scope_id).toBe(ANCHOR);
    expect(writeScopeIdFor).toHaveBeenCalledWith({
      userId: 'u1',
      key: 'C:\\work\\api\\notes.md',
      value: 'C:\\work\\api\\notes.md',
      category: 'mnemos_document',
    });
  });

  it('gives a deletion the scope of the write', async () => {
    const enricher = new MnemosScopeArgumentEnricher(scopePort());

    const args = await enricher.enrich({
      serverId: 'mnemos',
      toolName: 'delete_memory',
      args: { source_file: 'notes.md' },
    });

    expect(args.scope_id).toBe(ANCHOR);
  });

  it('overrides a scope the model tried to choose', async () => {
    const enricher = new MnemosScopeArgumentEnricher(scopePort());

    const args = await enricher.enrich({
      serverId: 'mnemos',
      toolName: 'search_memory',
      args: { query: 'x', scope_ids: ['profile:p2@profile'] },
    });

    expect(args.scope_ids).toEqual([ANCHOR, PROFILE]);
  });

  it('leaves the tools of another server untouched', async () => {
    const enricher = new MnemosScopeArgumentEnricher(scopePort());

    const args = await enricher.enrich({
      serverId: 'other-server',
      toolName: 'search_memory',
      args: { query: 'x' },
    });

    expect(args).toEqual({ query: 'x' });
  });

  it('leaves a tool that touches no collection untouched', async () => {
    const enricher = new MnemosScopeArgumentEnricher(scopePort());

    const args = await enricher.enrich({
      serverId: 'mnemos',
      toolName: 'scan_local_metadata',
      args: { keywords: ['note'] },
    });

    expect(args).toEqual({ keywords: ['note'] });
  });
});
