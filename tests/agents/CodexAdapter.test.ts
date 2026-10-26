import { CodexAdapter } from '../../src/domain/execution/agents/CodexAdapter';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('CodexAdapter', () => {
  it('delegates legacy executeDirect calls to the real Codex CLI adapter', async () => {
    const cliAdapter = asPartial({
      executeDirect: jest.fn().mockResolvedValue({
        success: true,
        stdout: 'ok',
        stderr: null,
      }),
    });
    const adapter = new CodexAdapter(cliAdapter);
    const task = asPartial({
      task_id: 'task-codex-1',
      normalized_message: '/codex revise o modulo atual',
    });

    const result = await adapter.executeDirect(task, ['revise o modulo atual'], 'core');

    expect(cliAdapter.executeDirect).toHaveBeenCalledWith(
      task,
      ['revise o modulo atual'],
      'core',
    );
    expect(result.success).toBe(true);
  });
});
