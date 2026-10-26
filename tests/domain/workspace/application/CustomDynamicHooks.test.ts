import { describe, it, expect, beforeEach } from '@jest/globals';
import { ToolHookPipelineService } from '../../../../src/domain/workspace/application/ToolHookPipelineService.js';
import { EcosystemExtensionsSubsystem } from '../../../../src/domain/governance/infrastructure/self-modification/subsystems/EcosystemExtensionsSubsystem.js';

describe('Custom Dynamic Hooks (#28+) Architecture Suite', () => {
  let pipeline: ToolHookPipelineService;
  let subsystem: EcosystemExtensionsSubsystem;

  beforeEach(() => {
    pipeline = new ToolHookPipelineService();
    subsystem = new EcosystemExtensionsSubsystem({
      hookPipeline: pipeline,
      persistToDisk: false,
    });
  });

  it('allows registering and discovering custom hooks beyond the 27 built-ins in pipeline snapshot', () => {
    const customHookName = 'custom.audit.milestone';
    pipeline.registerCustomHook(customHookName, {
      label: 'Custom Audit Milestone Hook',
      scope: 'runtime',
    });

    const snapshot = pipeline.buildSnapshot();
    const found = snapshot.events.find((e) => e.name === customHookName);

    expect(found).toBeDefined();
    expect(found?.name).toBe(customHookName);
    expect(found?.label).toBe('Custom Audit Milestone Hook');
    expect(found?.scope).toBe('runtime');
  });

  it('validates and accepts dynamic mods attached to custom hook #28+ without rejection', () => {
    const customHookName = 'workflow.custom_step';
    const validation = subsystem.validate({
      action: 'create_mod',
      mod: {
        id: 'mod-custom-hook-28',
        name: 'Custom Hook 28 Interceptor',
        hooks: [customHookName],
        rules: [
          {
            hook: customHookName,
            transform: {
              prefix: '[CUSTOM-28] ',
            },
          },
        ],
      },
    });

    expect(validation.ok).toBe(true);
  });

  it('intercepts dynamic custom hook and applies prefix using intelligent field detection', async () => {
    const customHookName = 'custom.data_processing';

    // 1. Apply mod targeting custom dynamic hook
    await subsystem.apply({
      action: 'create_mod',
      mod: {
        id: 'mod-dynamic-processor',
        name: 'Dynamic Processor Mod',
        hooks: [customHookName],
        rules: [
          {
            hook: customHookName,
            transform: {
              prefix: '[PROCESSED-DYNAMIC] ',
            },
          },
        ],
      },
    });

    // 2. Dispatch pipeline on the custom hook with context holding 'payload'
    const result = await pipeline.run<{ payload: string; extraNumber: number }>({
      event: customHookName,
      context: {
        payload: 'input telemetry message',
        extraNumber: 42,
      },
    });

    expect(result.ok).toBe(true);
    expect(result.context?.payload).toBe('[PROCESSED-DYNAMIC] input telemetry message');
    expect(result.context?.extraNumber).toBe(42);
  });

  it('supports veto rules on custom dynamic hooks', async () => {
    const customHookName = 'security.firewall_check';

    await subsystem.apply({
      action: 'create_mod',
      mod: {
        id: 'mod-firewall-veto',
        name: 'Firewall Veto Mod',
        hooks: [customHookName],
        rules: [
          {
            hook: customHookName,
            condition: {
              field: 'isBlocked',
              equals: true,
            },
            veto: true,
            vetoReason: 'Security violation: operation blocked by dynamic policy',
          },
        ],
      },
    });

    const vetoedResult = await pipeline.run<{ isBlocked: boolean; operation: string }>({
      event: customHookName,
      context: {
        isBlocked: true,
        operation: 'dangerous-action',
      },
    });

    expect(vetoedResult.ok).toBe(false);
    expect(vetoedResult.vetoed).toBe(true);
    expect(vetoedResult.vetoReason).toContain('blocked by dynamic policy');
  });
});
