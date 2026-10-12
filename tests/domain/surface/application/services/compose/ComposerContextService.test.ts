import { ComposerContextService } from '../../../../../../src/domain/surface/application/services/compose/ComposerContextService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ComposerContextService', () => {
  it('appends file and artifact context to the execution message', () => {
    const service = new ComposerContextService();

    const result = service.buildExecutionText(
      '/task review this',
      asPartial([
        {
          id: 'action:file',
          type: 'action',
          label: '#use-file:index.ts',
          payload: {
            action: 'attach_file_context',
            fileName: 'index.ts',
            path: 'C:/repo/src/index.ts',
            workspace: 'C:/repo',
            taskId: 'task-123456789',
          },
        },
        {
          id: 'action:artifact',
          type: 'action',
          label: '#use-artifact:build-log',
          payload: {
            action: 'attach_artifact_context',
            name: 'build.log',
            path: 'C:/repo/output/build.log',
            summary: 'Main build log.',
            taskId: 'task-123456789',
          },
        },
      ]),
    );

    expect(result).toContain('/task review this');
    expect(result).toContain('[Composer context]');
    expect(result).toContain('Selected file for this request:');
    expect(result).toContain('Path: C:/repo/src/index.ts');
    expect(result).toContain('Selected artifact for this request:');
    expect(result).toContain('Summary: Main build log.');
  });

  it('treats a selected command as explicit execution context', () => {
    const service = new ComposerContextService();
    const mentions = asPartial([{
      id: '/task',
      type: 'command',
      label: '/task',
      payload: { command: '/task' },
    }]);

    expect(service.hasCommandMention(mentions)).toBe(true);
    expect(service.buildExecutionText('review this change', mentions)).toBe('/task review this change');
    expect(service.buildExecutionText('/task review this change', mentions)).toBe('/task review this change');
  });

  it('flags context actions without a natural-language follow-up', () => {
    const service = new ComposerContextService();

    expect(
      service.hasPendingFollowupActionWithoutMessage(
        '   ',
        asPartial([
          {
            id: 'action:file',
            type: 'action',
            label: '#use-file:index.ts',
            payload: { action: 'attach_file_context' },
          },
        ]),
      ),
    ).toBe(true);

    expect(
      service.hasPendingFollowupActionWithoutMessage(
        'analyze this file',
        asPartial([
          {
            id: 'action:file',
            type: 'action',
            label: '#use-file:index.ts',
            payload: { action: 'attach_file_context' },
          },
        ]),
      ),
    ).toBe(false);
  });
});
