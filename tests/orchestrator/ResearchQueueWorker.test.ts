import { ResearchQueueWorker } from '../../src/domain/execution/orchestrator/ResearchQueueWorker';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


jest.setTimeout(15000);

describe('ResearchQueueWorker', () => {
  it('executes queued research tasks and delivers the result to Telegram', async () => {
    const task = asPartial({
      task_id: 'task-research-1',
      chat_id: '42',
      user_id: '42',
      command_type: '/research',
      normalized_message: 'ultimas noticias de ia',
      status: 'pending',
      result_summary: null,
      error_summary: null,
      metadata: {
        research_query: 'ultimas noticias de ia',
      },
    });
    const taskManager = asPartial({
      claimNextTaskByCommands: jest.fn().mockReturnValue(task),
      advanceState: jest.fn((targetTask: unknown, status: string) => {
        targetTask.status = status;
      }),
      saveTask: jest.fn(),
    });
    const deepSearchService = asPartial({
      research: jest.fn().mockResolvedValue('resultado sintetizado'),
      deepResearch: jest.fn(),
    });
    const botApi = asPartial({
      sendMessage: jest.fn().mockResolvedValue(undefined),
    });
    const worker = new ResearchQueueWorker({
      taskManager,
      deepSearchService,
      botApi,
      log: jest.fn(),
    });

    await (asPartial(worker)).tick();

    expect(deepSearchService.research).toHaveBeenCalledWith('ultimas noticias de ia');
    expect(botApi.sendMessage).toHaveBeenCalled();
    expect(task.status).toBe('completed');
    expect(task.result_summary).toContain('resultado sintetizado');
  });
});
