import { ZavorthAgentOperatingSystemActionService } from '../../../../src/domain/execution/application/ZavorthAgentOperatingSystemActionService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ZavorthAgentOperatingSystemActionService', () => {
  it('starts an SDD loop through the workflow controller', async () => {
    const handleWorkflow = jest.fn(async (_ctx: unknown, args: string) => {
      expect(args).toBe('sdd multisurface/shared-command-contract');
    });

    const service = new ZavorthAgentOperatingSystemActionService({
      workflowController: {
        handleWorkflow,
      },
      teamCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          teams: [
            {
              id: 'sdd',
              label: 'SDD Loop Team',
            },
          ],
        })),
      }),
      agentOperatingSystemService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { loops: 1 },
        })),
      }),
      capabilityCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          agentOs: { summary: { loops: 1 } },
        })),
      }),
    });

    const result = await service.execute({
      actionId: 'start_loop',
      teamId: 'sdd',
      featureId: 'multisurface/shared-command-contract',
    });

    expect(handleWorkflow).toHaveBeenCalledTimes(1);
    expect(result.action).toEqual(
      expect.objectContaining({
        actionId: 'start_loop',
        teamId: 'sdd',
        command: '/workflow sdd multisurface/shared-command-contract',
      }),
    );
    expect(result.capabilities).toEqual(
      expect.objectContaining({
        agentOs: expect.any(Object),
      }),
    );
  });

  it('resumes a loop through the workflow controller', async () => {
    const handleWorkflow = jest.fn(async (_ctx: unknown, args: string) => {
      expect(args).toBe('resume wf-sdd-001 spec');
    });

    const service = new ZavorthAgentOperatingSystemActionService({
      workflowController: {
        handleWorkflow,
      },
      teamCatalogService: asPartial({
        buildSnapshot: jest.fn(() => ({
          teams: [
            {
              id: 'sdd',
              label: 'SDD Loop Team',
            },
          ],
        })),
      }),
      agentOperatingSystemService: asPartial({
        buildSnapshot: jest.fn(() => ({
          summary: { loops: 1 },
        })),
      }),
    });

    const result = await service.execute({
      actionId: 'resume_loop',
      workflowRunId: 'wf-sdd-001',
      resumeStageId: 'spec',
      teamId: 'sdd',
    });

    expect(handleWorkflow).toHaveBeenCalledTimes(1);
    expect(result.action).toEqual(
      expect.objectContaining({
        actionId: 'resume_loop',
        workflowRunId: 'wf-sdd-001',
        command: '/workflow resume wf-sdd-001 spec',
      }),
    );
  });
});
