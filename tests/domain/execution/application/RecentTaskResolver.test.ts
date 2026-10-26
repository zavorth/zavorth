import { RecentTaskResolver } from '../../../../src/domain/execution/application/RecentTaskResolver.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('RecentTaskResolver', () => {
  it('prefers an active task when the user asks a short follow-up', () => {
    const resolver = new RecentTaskResolver(asPartial({
      getRecentTasks: jest.fn().mockReturnValue([
        {
          task_id: 'task-running',
          status: 'running',
          raw_message: '/ag pesquise noticias',
          normalized_message: '/ag pesquise noticias',
          command_type: '/ag',
          intent: 'plan_execution',
          result_summary: 'Coletando fontes',
        },
        {
          task_id: 'task-completed',
          status: 'completed',
          raw_message: '/research noticias',
          normalized_message: '/research noticias',
          command_type: '/research',
          intent: 'query',
          result_summary: 'Resumo final',
        },
      ]),
    }));

    const reply = resolver.resolve('user-1', 'current-task', 'cadê?');

    expect(reply).toContain('The last task is still running.');
    expect(reply).toContain('task-run');
    expect(reply).toContain('Coletando fontes');
  });
});
