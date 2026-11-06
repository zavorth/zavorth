import { GatewayProjectFactsAdapter } from '../../src/domain/memory/infrastructure/workspace/GatewayProjectFactsAdapter.js';
import type { GatewayRpcTransport } from '../../src/domain/memory/infrastructure/workspace/GatewayRpcTransport.js';

type Call = { method: string; params: Record<string, unknown> };

const transportOf = (
  answers: Record<string, unknown>,
  calls: Call[] = [],
): GatewayRpcTransport => ({
  request: async (method: string, params: Record<string, unknown>) => {
    calls.push({ method, params });
    const answer = answers[method];
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  },
});

describe('GatewayProjectFactsAdapter (the project authority, in the shape the plane consumes)', () => {
  it('asks the gateway for the project of a working directory', async () => {
    const calls: Call[] = [];
    const adapter = new GatewayProjectFactsAdapter(
      transportOf(
        {
          'projects.for_cwd': {
            project: { id: 'proj-7', primary_path: 'C:\\work\\api' },
            cwd: 'C:\\work\\api',
            branch: 'feat/memory-scope',
          },
        },
        calls,
      ),
    );

    const resolved = await adapter.projectForCwd('p1', 'C:\\work\\api');

    expect(resolved).toEqual({
      projectId: 'proj-7',
      cwd: 'C:\\work\\api',
      branch: 'feat/memory-scope',
    });
    expect(calls[0]).toEqual({
      method: 'projects.for_cwd',
      params: { profile: 'p1', cwd: 'C:\\work\\api' },
    });
  });

  it('reports no project when the gateway knows none for the folder', async () => {
    const adapter = new GatewayProjectFactsAdapter(
      transportOf({ 'projects.for_cwd': { project: null, cwd: 'C:\\work\\api' } }),
    );

    const resolved = await adapter.projectForCwd('p1', 'C:\\work\\api');

    expect(resolved?.projectId).toBeNull();
  });

  it('reads the active project of the profile', async () => {
    const calls: Call[] = [];
    const adapter = new GatewayProjectFactsAdapter(
      transportOf({ 'projects.list': { projects: [], active_id: 'proj-active' } }, calls),
    );

    const active = await adapter.activeProjectForProfile('p1');

    expect(active).toBe('proj-active');
    expect(calls[0]).toEqual({ method: 'projects.list', params: { profile: 'p1' } });
  });

  it('reports no active project when the profile has none', async () => {
    const adapter = new GatewayProjectFactsAdapter(
      transportOf({ 'projects.list': { projects: [], active_id: null } }),
    );

    expect(await adapter.activeProjectForProfile('p1')).toBeNull();
  });

  it('finds where a project lives', async () => {
    const adapter = new GatewayProjectFactsAdapter(
      transportOf({
        'projects.list': {
          projects: [
            { id: 'proj-7', primary_path: 'C:\\work\\api' },
            { id: 'proj-8', folders: [{ path: 'C:\\work\\web' }] },
          ],
          active_id: 'proj-7',
        },
      }),
    );

    expect(await adapter.projectRootFor('p1', 'proj-7')).toBe('C:\\work\\api');
    expect(await adapter.projectRootFor('p1', 'proj-8')).toBe('C:\\work\\web');
  });

  it('reports no root for a project the gateway does not know', async () => {
    const adapter = new GatewayProjectFactsAdapter(
      transportOf({ 'projects.list': { projects: [], active_id: null } }),
    );

    expect(await adapter.projectRootFor('p1', 'proj-unknown')).toBeNull();
  });

  it('surfaces the failure of the gateway instead of inventing a project', async () => {
    const adapter = new GatewayProjectFactsAdapter(
      transportOf({ 'projects.list': new Error('gateway offline') }),
    );

    await expect(adapter.activeProjectForProfile('p1')).rejects.toThrow(/gateway offline/i);
  });
});
