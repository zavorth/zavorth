import { NestedSessionReporter } from '../../../../../src/domain/execution/application/services/NestedSessionReporter.js';
import type { AgentRunRuntimeEventBus } from '../../../../../src/domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

describe('NestedSessionReporter', () => {
  let eventBus: AgentRunRuntimeEventBus;
  let emittedEvents: Array<{ type: string; payload: unknown }>;

  beforeEach(() => {
    emittedEvents = [];
    eventBus = {
      emit: jest.fn(async (event, payload) => {
        emittedEvents.push({ type: String(event), payload });
      }),
    };
  });

  it('records structured outcome report and calculates duration', async () => {
    const reporter = new NestedSessionReporter(eventBus);

    const report = await reporter.reportOutcome({
      parentSessionId: 'parent-1',
      childSessionId: 'child-10',
      subagentRole: 'Refactor Specialist',
      taskDescription: 'Extract shared utilities into domain contracts',
      status: 'completed',
      summary: 'Successfully refactored 3 files and added unit tests.',
      changedFiles: ['src/domain/util.ts', 'src/domain/types.ts'],
      startedAt: 1000,
      endedAt: 3500,
    });

    expect(report.parentSessionId).toBe('parent-1');
    expect(report.childSessionId).toBe('child-10');
    expect(report.status).toBe('completed');
    expect(report.durationMs).toBe(2500);
    expect(report.changedFiles).toEqual(['src/domain/util.ts', 'src/domain/types.ts']);
    expect(eventBus.emit).toHaveBeenCalledWith(
      'agent.subsession.reported',
      expect.objectContaining({
        parentSessionId: 'parent-1',
        childSessionId: 'child-10',
        status: 'completed',
      }),
    );
  });

  it('aggregates multiple child reports under the same parent', async () => {
    const reporter = new NestedSessionReporter(eventBus);

    await reporter.reportOutcome({
      parentSessionId: 'parent-alpha',
      childSessionId: 'child-1',
      subagentRole: 'Researcher',
      taskDescription: 'Explore codebase',
      status: 'completed',
      summary: 'Found 4 candidate files',
      startedAt: 1000,
      endedAt: 2000,
    });

    await reporter.reportOutcome({
      parentSessionId: 'parent-alpha',
      childSessionId: 'child-2',
      subagentRole: 'Writer',
      taskDescription: 'Write documentation',
      status: 'failed',
      summary: 'Syntax error in markdown template',
      error: 'Template parse failure',
      startedAt: 2500,
      endedAt: 3000,
    });

    const reports = reporter.getReportsForParent('parent-alpha');
    expect(reports.length).toBe(2);
    expect(reports[0].subagentRole).toBe('Researcher');
    expect(reports[1].status).toBe('failed');
    expect(reports[1].error).toBe('Template parse failure');
  });

  it('clears parent reports correctly', async () => {
    const reporter = new NestedSessionReporter(eventBus);
    await reporter.reportOutcome({
      parentSessionId: 'parent-beta',
      childSessionId: 'child-3',
      subagentRole: 'Tester',
      taskDescription: 'Run test suite',
      status: 'completed',
      summary: 'All tests green',
      startedAt: 1000,
      endedAt: 1500,
    });

    expect(reporter.getReportsForParent('parent-beta').length).toBe(1);
    reporter.clearReportsForParent('parent-beta');
    expect(reporter.getReportsForParent('parent-beta').length).toBe(0);
  });
});
