import { TaskManager } from '../../src/domain/execution/orchestrator/TaskManager';

describe('TaskManager completion hook', () => {
  function makeManager() {
    const taskRepo = {
      save: jest.fn(),
      getById: jest.fn(),
      getPendingTasks: jest.fn().mockReturnValue([]),
      getRecentTasks: jest.fn().mockReturnValue([]),
      getLatestTaskForUser: jest.fn(),
    } as never;
    return new TaskManager(taskRepo, { log: jest.fn() } as never);
  }

  it('notifies onCompleted when landing on completed', () => {
    const manager = makeManager();
    const task = manager.createPendingTask('chat-1', 'user-1', '/run x', '/run x', '/run');
    const notices: Array<{ taskId: string }> = [];
    manager.advanceState(task, 'parsed');
    manager.advanceState(task, 'planned');
    manager.advanceState(task, 'running');
    manager.advanceState(task, 'completed', { onCompleted: (notice) => notices.push(notice) });
    expect(notices).toHaveLength(1);
    expect(notices[0]?.taskId).toBe(task.task_id);
  });

  it('stays silent on non-completed transitions and swallows hook errors', () => {
    const manager = makeManager();
    const task = manager.createPendingTask('chat-1', 'user-1', '/run x', '/run x', '/run');
    const notices: unknown[] = [];
    manager.advanceState(task, 'parsed', { onCompleted: (notice) => notices.push(notice) });
    expect(notices).toHaveLength(0);
    manager.advanceState(task, 'planned');
    manager.advanceState(task, 'running');
    expect(() => manager.advanceState(task, 'completed', {
      onCompleted: () => {
        throw new Error('listener blew up');
      },
    })).not.toThrow();
    expect(task.status).toBe('completed');
  });
});
