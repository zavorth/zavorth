import { describe, expect, it } from 'vitest';
import {
  buildContextMentionCandidates,
  buildMentionContextPreamble,
  filterMentionCandidates,
} from '../src/core/session/mentions';

describe('buildContextMentionCandidates', () => {
  it('combines bots, @widget.<slug>, and @session.<slug> excluding the active session', () => {
    const candidates = buildContextMentionCandidates({
      bots: [{ id: 'architect', name: 'Architect', role: 'planner' }],
      widgets: [{ id: 'w-1', title: 'Solar System Chart', template: 'chart-view' }],
      sessions: [
        { id: 's-active', title: 'Current Chat' },
        { id: 's-prev', title: 'Benchmark Report' },
      ],
      activeSessionId: 's-active',
    });

    expect(candidates.map((c) => c.handle)).toEqual([
      'architect',
      'widget.solar-system-chart',
      'session.benchmark-report',
    ]);

    expect(filterMentionCandidates(candidates, 'widget').map((c) => c.handle)).toEqual([
      'widget.solar-system-chart',
    ]);
    expect(filterMentionCandidates(candidates, 'session').map((c) => c.handle)).toEqual([
      'session.benchmark-report',
    ]);
  });

  it('resolves @widget and @session tokens into a provider-agnostic <referenced_context> preamble', () => {
    const preamble = buildMentionContextPreamble(
      'Update @widget.solar-system-chart using insights from @session.benchmark-report',
      {
        widgets: [
          {
            id: 'w-1',
            title: 'Solar System Chart',
            template: 'chart-view',
            report: { title: 'Planets', series: [139820, 116460] },
          },
        ],
        sessions: [
          {
            id: 's-prev',
            title: 'Benchmark Report',
            messages: [
              { role: 'user', content: 'Run NVIDIA benchmark' },
              { role: 'assistant', content: 'Zavorth scored 100/100 on all 3 tasks.' },
            ],
          },
        ],
      },
    );

    expect(preamble).toContain('<referenced_context>');
    expect(preamble).toContain('handle="@widget.solar-system-chart"');
    expect(preamble).toContain('139820');
    expect(preamble).toContain('handle="@session.benchmark-report"');
    expect(preamble).toContain('Zavorth scored 100/100');
  });

  it('returns empty string when prompt has no @widget or @session tokens', () => {
    expect(buildMentionContextPreamble('Hello world', { widgets: [], sessions: [] })).toBe('');
  });
});
