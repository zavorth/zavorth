import { JulesQueueWorker } from '../../src/domain/execution/orchestrator/JulesQueueWorker';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


jest.setTimeout(15000);

describe('JulesQueueWorker', () => {
  it('delivers the final Jules result to Telegram when the remote session completes', async () => {
    const task = asPartial({
      task_id: 'task-jules-1',
      chat_id: '42',
      user_id: '42',
      command_type: '/jules',
      status: 'delivery_pending',
      result_summary: null,
      diff_summary: null,
      error_summary: null,
      metadata: {
        jules_session_id: 'sessions/123',
      },
    });
    const taskManager = asPartial({
      claimNextTaskByCommands: jest.fn().mockReturnValue(task),
      advanceState: jest.fn((targetTask: unknown, status: string) => {
        targetTask.status = status;
      }),
      saveTask: jest.fn(),
    });
    const botApi = asPartial({
      sendMessage: jest.fn().mockResolvedValue(undefined),
    });
    const worker = new JulesQueueWorker({
      taskManager,
      botApi,
      log: jest.fn(),
      julesClient: {
        inspectSession: jest.fn().mockResolvedValue({
          state: 'COMPLETED',
          summary: 'Resumo final do Jules',
          diffUrl: 'https://example.com/diff/123',
        }),
      },
    });

    await (asPartial(worker)).tick();

    expect(botApi.sendMessage).toHaveBeenCalled();
    expect(task.result_summary).toBe('Resumo final do Jules');
    expect(task.diff_summary).toBe('https://example.com/diff/123');
    expect(task.status).toBe('completed');
  });

  it('keeps Jules tasks in waiting_approval while the external plan still awaits approval', async () => {
    const task = asPartial({
      task_id: 'task-jules-approval',
      chat_id: '42',
      user_id: '42',
      command_type: '/jules',
      status: 'waiting_approval',
      result_summary: null,
      diff_summary: null,
      error_summary: null,
      metadata: {
        jules_session_id: 'sessions/approval',
      },
    });
    const taskManager = asPartial({
      claimNextTaskByCommands: jest.fn().mockReturnValue(task),
      advanceState: jest.fn((targetTask: unknown, status: string) => {
        targetTask.status = status;
      }),
      saveTask: jest.fn(),
    });
    const botApi = asPartial({
      sendMessage: jest.fn().mockResolvedValue(undefined),
    });
    const worker = new JulesQueueWorker({
      taskManager,
      botApi,
      log: jest.fn(),
      julesClient: {
        inspectSession: jest.fn().mockResolvedValue({
          state: 'PLAN_REVIEW',
        }),
      },
    });

    await (asPartial(worker)).tick();

    expect(task.status).toBe('waiting_approval');
    expect(task.metadata.jules_requires_approval).toBe(true);
    expect(botApi.sendMessage).not.toHaveBeenCalled();
  });
});
