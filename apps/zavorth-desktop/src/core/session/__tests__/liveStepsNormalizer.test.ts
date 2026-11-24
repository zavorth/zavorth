import { describe, expect, it } from 'vitest';
import { normalizeSessionLiveSteps } from '../liveStepsNormalizer';

describe('normalizeSessionLiveSteps', () => {
  it('normalizes update_steps tool payloads and preserves startedAt across updates', () => {
    const t0 = 1_700_000_000_000;
    const first = normalizeSessionLiveSteps(
      {
        steps: [
          { id: 's1', title: 'Inspect backend protocol', status: 'completed' },
          { id: 's2', title: 'Render live banner', status: 'in_progress', detail: 'Wiring ChatStreamView' },
          { id: 's3', title: 'Verify screenshots', status: 'pending' },
        ],
        summary: 'Wiring ChatStreamView',
      },
      null,
      t0,
    );

    expect(first).not.toBeNull();
    expect(first?.startedAt).toBe(t0);
    expect(first?.completedAt).toBeNull();
    expect(first?.steps).toHaveLength(3);
    expect(first?.steps[1]?.detail).toBe('Wiring ChatStreamView');

    const t1 = t0 + 45_000;
    const finished = normalizeSessionLiveSteps(
      {
        steps: [
          { id: 's1', title: 'Inspect backend protocol', status: 'completed' },
          { id: 's2', title: 'Render live banner', status: 'completed' },
          { id: 's3', title: 'Verify screenshots', status: 'completed' },
        ],
        summary: 'All checks passed',
      },
      first,
      t1,
    );

    expect(finished?.startedAt).toBe(t0);
    expect(finished?.completedAt).toBe(t1);
    expect(finished?.summary).toBe('All checks passed');
  });

  it('normalizes gateway todo.updated payloads', () => {
    const state = normalizeSessionLiveSteps(
      {
        todos: [
          { content: 'Criar arquitetura', status: 'done' },
          { label: 'Testar fluxo em tempo real', status: 'running' },
        ],
      },
      null,
      5000,
    );

    expect(state?.steps.map((s) => ({ title: s.title, status: s.status }))).toEqual([
      { title: 'Criar arquitetura', status: 'completed' },
      { title: 'Testar fluxo em tempo real', status: 'in_progress' },
    ]);
  });
});
