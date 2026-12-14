import { beforeEach, describe, expect, it } from 'vitest';
import {
  $desktopWidgets,
  getDesktopWidgetOutcome,
  recordDesktopWidgetOutcome,
  upsertDesktopWidget,
} from '../src/core/prism/widgetsStore';

/**
 * Phase 5 item 3 (return channel): a widget outcome is persisted in the
 * widget's synced state, survives re-reads, and malformed stored values are
 * never trusted.
 */
describe('desktop widget outcome channel', () => {
  beforeEach(() => {
    $desktopWidgets.set({});
  });

  it('records and reads back a structured outcome', () => {
    const widget = upsertDesktopWidget({ id: 'w-quiz-1', title: 'Quiz', template: 'quiz', report: {} });

    const recorded = recordDesktopWidgetOutcome(widget.id, {
      kind: 'quiz',
      summary: 'Quiz — Score: 2/3',
      data: { answers: { q1: 'a' }, correct: 2, total: 3, graded: true },
      recordedAt: 1234,
    });

    expect(recorded).toEqual({
      kind: 'quiz',
      summary: 'Quiz — Score: 2/3',
      data: { answers: { q1: 'a' }, correct: 2, total: 3, graded: true },
      recordedAt: 1234,
    });
    expect(getDesktopWidgetOutcome(widget.id)).toEqual(recorded);
  });

  it('returns null for unknown widgets and writes nothing', () => {
    expect(recordDesktopWidgetOutcome('missing', { kind: 'quiz', summary: 'x', data: {} })).toBeNull();
    expect(getDesktopWidgetOutcome('missing')).toBeNull();
  });

  it('rejects malformed persisted outcomes instead of trusting them', () => {
    const widget = upsertDesktopWidget({ id: 'w-quiz-2', title: 'Quiz', template: 'quiz', report: {} });
    $desktopWidgets.set({
      [widget.id]: {
        ...widget,
        state: { __outcome: { kind: 42, summary: 'x', data: [] } },
      },
    });

    expect(getDesktopWidgetOutcome(widget.id)).toBeNull();
  });
});
