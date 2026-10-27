import { A2aTaskStore } from '../../../../../../src/domain/channels/infrastructure/plugins/a2a/A2aTaskStore.js';
import type { A2aTask } from '../../../../../../src/domain/channels/infrastructure/plugins/a2a/A2aProtocol.js';

describe('A2aTaskStore — the task lifecycle machine', () => {
  it('creates a submitted task and exposes a public listing without bodies', () => {
    const store = new A2aTaskStore({ newTaskId: () => 'task-1' });
    const task = store.createTask({ contextId: 'ctx-1', callerName: 'helper', text: 'Do the thing.', direction: 'inbound' });

    expect(task.id).toBe('task-1');
    expect(task.status.state).toBe('submitted');
    expect(store.get('task-1')?.id).toBe('task-1');

    const listing = store.list();
    expect(listing).toHaveLength(1);
    expect(listing[0]).toEqual({ id: 'task-1', contextId: 'ctx-1', state: 'submitted' });
  });

  it('walks the legal lifecycle: submitted → working → completed with a reply artifact', () => {
    const store = new A2aTaskStore({ newTaskId: () => 'task-2' });
    store.createTask({ contextId: 'ctx-2', callerName: 'peer', text: 'Plan the launch.', direction: 'inbound' });

    const working = store.transition('task-2', 'working');
    expect(working?.status.state).toBe('working');

    const completed = store.transition('task-2', 'completed', {
      messageText: 'Here is the plan.',
      artifactText: 'Launch plan artifact.',
    });
    expect(completed?.status.state).toBe('completed');
    expect(completed?.status.message?.parts[0].text).toBe('Here is the plan.');
    expect(completed?.status.artifacts?.[0].parts[0].text).toBe('Launch plan artifact.');
  });

  it('refuses illegal transitions fail-closed', () => {
    const store = new A2aTaskStore({ newTaskId: () => 'task-3' });
    store.createTask({ contextId: 'ctx-3', callerName: 'peer', text: 'Cancel me.', direction: 'inbound' });

    // input-required is only reachable from working — never from submitted.
    expect(store.transition('task-3', 'input-required')).toBeNull();
    expect(store.get('task-3')?.status.state).toBe('submitted');

    store.transition('task-3', 'canceled');
    expect(store.transition('task-3', 'working')).toBeNull();
    expect(store.get('task-3')?.status.state).toBe('canceled');
  });

  it('refuses transitions for unknown tasks', () => {
    const store = new A2aTaskStore();
    expect(store.transition('ghost', 'working')).toBeNull();
    expect(store.get('ghost')).toBeNull();
  });

  it('fans task updates out to live subscribers', () => {
    const store = new A2aTaskStore({ newTaskId: () => 'task-4' });
    store.createTask({ contextId: 'ctx-4', callerName: 'peer', text: 'Stream me.', direction: 'inbound' });

    const seen: string[] = [];
    const unsubscribe = store.subscribe('task-4', (task: A2aTask) => {
      seen.push(task.status.state);
    });

    store.transition('task-4', 'working');
    unsubscribe();
    store.transition('task-4', 'completed', { messageText: 'done' });

    expect(seen).toEqual(['working']);
  });

  it('registers and lists push notification configs', () => {
    const store = new A2aTaskStore({ newTaskId: () => 'task-5' });
    store.registerPushConfig('task-5', { url: 'https://peer.example/hook', token: 'tok' });
    expect(store.getPushConfigs('task-5')).toEqual([{ url: 'https://peer.example/hook', token: 'tok' }]);
  });
});
