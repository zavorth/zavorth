import { type SkillMetadata } from '../../../../../../src/domain/ecosystem/skills/skills/SkillPackageService.js';
import { ComposerCatalogService } from '../../../../../../src/domain/surface/application/services/compose/ComposerCatalogService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ComposerCatalogService', () => {
  it('builds a semantically useful catalog for the current web session', async () => {
    const taskManager = {
      getRecentTasksByChat: jest.fn().mockReturnValue([
        {
          task_id: 'task-123456789',
          status: 'running',
          raw_message: '/plan review the repo',
          normalized_message: '/plan review the repo',
          command_type: '/plan',
          executor_used: 'codex',
          workspace: 'C:/repo',
          metadata: {
            workflow_run_id: 'wf-ship-demo-001',
            workflow_trigger_feature_id: null,
          },
          target_files: ['C:/repo/src/index.ts'],
          artifacts: [
            {
              id: 'artifact-123',
              key: 'build-log',
              type: 'document',
              kind: 'report',
              name: 'build.log',
              source: 'local',
              path: 'C:/repo/output/build.log',
              url: null,
              mimeType: 'text/plain',
              summary: 'Main build log.',
              description: null,
              previewText: null,
              sizeBytes: 2048,
              exists: true,
              deliveryChannel: 'document',
              createdAt: '2026-03-29T00:00:00.000Z',
            },
          ],
        },
      ]),
    };
    const permissionService = {
      listRequests: jest.fn().mockResolvedValue([
        {
          permission_id: 'perm-123456789',
          task_id: 'task-123456789',
          executor: 'zavorthBridge',
          kind: 'ui_permission',
          scope: 'session',
          status: 'pending',
          reason: 'Open the remote UI to continue the task',
          requested_value: null,
          resolved_value: null,
          workspace: null,
          created_at: '2026-03-29T00:00:00.000Z',
          updated_at: '2026-03-29T00:00:00.000Z',
          requested_by: null,
          decided_by: null,
          decision_note: null,
          metadata: {},
        },
      ]),
    };
    const loadSkills = () =>
      [
        {
          name: 'debugging',
          description: 'Helps investigate bugs and failures.',
          dirPath: 'C:/skills/debugging',
          skillFilePath: 'C:/skills/debugging/SKILL.md',
          supportFilePaths: [],
        },
      ] as SkillMetadata[];
    const workflowRunService = {
      getRun: jest.fn().mockReturnValue({
        workflow_run_id: 'wf-ship-demo-001',
        workflow_name: 'ship',
        objective: 'Close final delivery.',
        workspace: 'C:/repo',
        workspace_context: null,
        created_at: '2026-03-29T00:00:00.000Z',
        updated_at: '2026-03-29T00:00:00.000Z',
        status: 'approval_pending',
        phases: [
          {
            id: 'maker',
            label: 'Codex Maker',
            executor: 'codex',
            role: 'maker',
            strategy_note: 'Initial implementation has already been completed.',
            index: 0,
            status: 'completed',
            task_id: 'task-123456789',
            attempt_count: 1,
            objective: 'Implement the final delivery.',
            handoff_summary: 'Implementation completed and ready for review.',
            started_at: '2026-03-29T00:00:00.000Z',
            finished_at: '2026-03-29T00:01:00.000Z',
            result_summary: 'Implementation completed.',
            artifact_count: 1,
          },
          {
            id: 'review',
            label: 'Final review',
            executor: 'external_executor',
            role: 'reviewer',
            strategy_note: 'Review with another executor before publishing.',
            index: 1,
            status: 'approval_pending',
            task_id: 'task-123456789',
            attempt_count: 1,
            objective: 'Review the final delivery.',
            handoff_summary: 'Validate before publishing.',
            started_at: '2026-03-29T00:01:00.000Z',
            finished_at: null,
            result_summary: 'Waiting for confirmation.',
            artifact_count: 0,
          },
        ],
        resume_stage: {
          id: 'review',
          label: 'Final review',
          executor: 'external_executor',
          strategy_note: 'Review with another executor before publishing.',
          status: 'approval_pending',
          index: 1,
          attempt_count: 1,
          task_id: 'task-123456789',
          objective: 'Review the final delivery.',
          handoff_summary: 'Validate before publishing.',
          result_summary: 'Waiting for confirmation.',
          reason: 'waiting for your confirmation to proceed',
        },
        resume_prompt: 'Resume the ship workflow from the Final review stage.',
        artifacts: [],
        artifacts_manifest: {},
      }),
    };

    const service = new ComposerCatalogService({
      taskManager: asPartial(taskManager),
      permissionService: asPartial(permissionService),
      commandCatalog: [
        {
          command: 'plan',
          description: 'Plans before executing.',
          section: 'execution',
          usage: '<task>',
        },
      ],
      commandAliases: {
        '/p': '/plan',
      },
      loadSkills,
      workflowRunService: asPartial(workflowRunService),
    });

    const catalog = await service.getCatalog('web:session-1');

    expect(catalog.commands).toHaveLength(1);
    expect(catalog.commands[0]).toMatchObject({
      id: '/plan',
      label: '/plan',
      type: 'command',
      aliases: ['/p'],
    });

    expect(catalog.skills).toHaveLength(1);
    expect(catalog.skills[0]).toMatchObject({
      id: 'debugging',
      label: '@debugging',
      type: 'skill',
    });

    expect(catalog.recentTasks).toHaveLength(1);
    expect(catalog.recentTasks[0]).toMatchObject({
      id: 'task-123456789',
      label: '#task-123',
      type: 'task',
    });
    expect(catalog.recentTasks[0].payload).toMatchObject({
      taskId: 'task-123456789',
      shortId: 'task-123',
      workflowRunId: 'wf-ship-demo-001',
      workflowFeatureId: null,
    });

    expect(catalog.pendingPermissions).toHaveLength(1);
    expect(catalog.pendingPermissions[0]).toMatchObject({
      id: 'perm-123456789',
      label: '#perm:perm-123',
      type: 'permission',
    });

    expect(catalog.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'artifact',
          label: '#artifact:build-log',
        }),
      ]),
    );
    expect(catalog.files).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'file',
          label: '#file:index.ts',
        }),
      ]),
    );

    expect(catalog.suggestedActions.map((item) => item.type)).toEqual(
      expect.arrayContaining(['action']),
    );
    expect(catalog.suggestedActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          description: expect.stringContaining('Final review'),
          payload: expect.objectContaining({
            action: 'resume_workflow',
            workflowRunId: 'wf-ship-demo-001',
            resumeStageLabel: 'Final review',
            resumeStageReason: 'waiting for your confirmation to proceed',
            resumePrompt: 'Resume the ship workflow from the Final review stage.',
          }),
        }),
        expect.objectContaining({
          label: '#resume-stage:final-review',
          description: expect.stringContaining('directly at stage Final review'),
          payload: expect.objectContaining({
            action: 'resume_workflow',
            workflowRunId: 'wf-ship-demo-001',
            resumeStageId: 'review',
            resumeStageLabel: 'Final review',
          }),
        }),
        expect.objectContaining({
          label: '#restart-stage:codex-maker',
          description: 'Rerun the workflow from stage Codex Maker',
          payload: expect.objectContaining({
            action: 'restart_workflow_stage',
            workflowRunId: 'wf-ship-demo-001',
            resumeStageId: 'maker',
            resumeStageLabel: 'Codex Maker',
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'approve_permission',
            scope: 'once',
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'attach_artifact_context',
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'compose_followup',
            draftMessage: expect.stringContaining('use this artifact as the main context'),
            attachedMentions: expect.arrayContaining([
              expect.objectContaining({
                payload: expect.objectContaining({
                  action: 'attach_artifact_context',
                }),
              }),
            ]),
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'describe_artifact',
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'redeliver_artifact',
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'attach_file_context',
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'compose_followup',
            draftMessage: expect.stringContaining('review this file'),
            attachedMentions: expect.arrayContaining([
              expect.objectContaining({
                payload: expect.objectContaining({
                  action: 'attach_file_context',
                }),
              }),
            ]),
          }),
        }),
        expect.objectContaining({
          payload: expect.objectContaining({
            action: 'describe_file',
          }),
        }),
      ]),
    );
    expect(permissionService.listRequests).toHaveBeenCalledWith('pending', 50);
  });

  it('still returns commands and skills without chat context', async () => {
    const service = new ComposerCatalogService({
      commandCatalog: [
        {
          command: 'status',
          description: 'Shows runtime health.',
          section: 'monitoring',
        },
      ],
      loadSkills: () =>
        [
          {
            name: 'system-design',
            description: 'Helps with architecture.',
            dirPath: 'C:/skills/system-design',
            skillFilePath: 'C:/skills/system-design/SKILL.md',
            supportFilePaths: [],
          },
        ] as SkillMetadata[],
    });

    const catalog = await service.getCatalog();

    expect(catalog.commands).toHaveLength(1);
    expect(catalog.skills).toHaveLength(1);
    expect(catalog.recentTasks).toEqual([]);
    expect(catalog.pendingPermissions).toEqual([]);
    expect(catalog.artifacts).toEqual([]);
    expect(catalog.files).toEqual([]);
  });

  it('suggests a direct SDD workflow follow-up when the recent workflow targets a feature', async () => {
    const taskManager = {
      getRecentTasksByChat: jest.fn().mockReturnValue([
        {
          task_id: 'task-sdd-123456',
          status: 'completed',
          raw_message: '/workflow sdd multisurface/shared-command-contract',
          normalized_message: '/workflow sdd multisurface/shared-command-contract',
          command_type: '/workflow',
          executor_used: 'codex',
          workspace: 'C:/repo',
          metadata: {
            workflow_run_id: 'wf-sdd-demo-001',
            workflow_trigger_feature_id: 'multisurface/shared-command-contract',
          },
          target_files: [],
          artifacts: [],
        },
      ]),
    };
    const workflowRunService = {
      getRun: jest.fn().mockReturnValue({
        workflow_run_id: 'wf-sdd-demo-001',
        workflow_name: 'sdd',
        objective: 'Execute the feature SDD loop.',
        workspace: 'C:/repo',
        origin: {},
        trigger: {
          feature_id: 'multisurface/shared-command-contract',
        },
        workspace_context: null,
        created_at: '2026-04-03T00:00:00.000Z',
        updated_at: '2026-04-03T00:00:00.000Z',
        status: 'completed',
        phases: [],
        resume_stage: null,
        resume_prompt: null,
        artifacts: [],
        artifacts_manifest: {},
      }),
    };

    const service = new ComposerCatalogService({
      taskManager: asPartial(taskManager),
      permissionService: asPartial({
        listRequests: jest.fn().mockResolvedValue([]),
      }),
      commandCatalog: [],
      loadSkills: () => [],
      workflowRunService: asPartial(workflowRunService),
    });

    const catalog = await service.getCatalog('web:session-sdd');

    expect(catalog.recentTasks[0].payload).toMatchObject({
      workflowRunId: 'wf-sdd-demo-001',
      workflowFeatureId: 'multisurface/shared-command-contract',
    });
    expect(catalog.suggestedActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: expect.stringContaining('#workflow-sdd:'),
          description: expect.stringContaining('feature loop'),
          payload: expect.objectContaining({
            action: 'compose_followup',
            draftMessage: '/workflow sdd multisurface/shared-command-contract',
            workflowFeatureId: 'multisurface/shared-command-contract',
            attachedMentions: [],
          }),
        }),
      ]),
    );
  });

  it('offers close for blocked workflows and removes resume hints after operator close', async () => {
    const taskManager = {
      getRecentTasksByChat: jest.fn().mockReturnValue([
        {
          task_id: 'task-123456789',
          status: 'blocked',
          raw_message: '/workflow ship close final delivery',
          normalized_message: '/workflow ship close final delivery',
          command_type: '/workflow',
          executor_used: 'codex',
          workspace: 'C:/repo',
          metadata: {
            workflow_run_id: 'wf-ship-demo-002',
          },
          target_files: [],
          artifacts: [],
        },
      ]),
    };
    const permissionService = {
      listRequests: jest.fn().mockResolvedValue([]),
    };
    const workflowRunService = {
      getRun: jest.fn()
        .mockReturnValueOnce({
          workflow_run_id: 'wf-ship-demo-002',
          workflow_name: 'ship',
          status: 'blocked',
          operator_state: 'active',
          trigger: {},
          resume_stage: {
            id: 'delivery',
            label: 'Final delivery',
            reason: 'Blocked waiting for operator decision.',
          },
          resume_prompt: 'Resume the ship workflow from the Final delivery stage.',
          phases: [],
        })
        .mockReturnValueOnce({
          workflow_run_id: 'wf-ship-demo-002',
          workflow_name: 'ship',
          status: 'blocked',
          operator_state: 'closed',
          trigger: {},
          resume_stage: null,
          resume_prompt: null,
          phases: [],
        }),
    };

    const service = new ComposerCatalogService({
      taskManager: asPartial(taskManager),
      permissionService: asPartial(permissionService),
      commandCatalog: [],
      commandAliases: {},
      loadSkills: () => [],
      workflowRunService: asPartial(workflowRunService),
    });

    const blockedCatalog = await service.getCatalog('web:session-blocked');
    expect(blockedCatalog.suggestedActions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: '#close-workflow:wf-ship-demo-002',
          payload: expect.objectContaining({
            action: 'close_workflow',
            workflowRunId: 'wf-ship-demo-002',
          }),
        }),
        expect.objectContaining({
          label: '#resume-workflow:wf-ship-demo-002',
        }),
      ]),
    );

    const closedCatalog = await service.getCatalog('web:session-closed');
    expect(closedCatalog.suggestedActions.some((item) => item.label === '#resume-workflow:wf-ship-demo-002')).toBe(false);
    expect(closedCatalog.suggestedActions.some((item) => item.label === '#close-workflow:wf-ship-demo-002')).toBe(false);
  });
});
