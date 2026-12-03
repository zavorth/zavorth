import { ChannelCommandParser } from '../../../../../../src/domain/channels/application/commands/ChannelCommandParser.js';
import { ZavorthChannelActionService } from '../../../../../../src/domain/channels/application/services/ZavorthChannelActionService.js';
import { ZavorthChannelMeshService } from '../../../../../../src/domain/channels/application/services/ZavorthChannelMeshService.js';
import { buildSharedSurfaceCommandServiceComposition } from '../../../../../../src/domain/surface/presentation/shared-surface/factory/SharedSurfaceCommandServiceFactory.js';
import { SharedSurfaceControlPlaneCommandPack } from '../../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceControlPlaneCommandPack';
import { SharedSurfacePresentationCommandPack } from '../../../../../../src/domain/surface/presentation/shared-surface/SharedSurfacePresentationCommandPack';
import { SharedSurfaceTaskControlCommandPack } from '../../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceTaskControlCommandPack';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('buildSharedSurfaceCommandServiceComposition', () => {
  it('builds the default shared-surface composition from minimal deps', async () => {
    const composition = await buildSharedSurfaceCommandServiceComposition({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
    });

    expect(composition.parser).toBeInstanceOf(ChannelCommandParser);
    expect(composition.controlPlaneCommandPack).toBeInstanceOf(SharedSurfaceControlPlaneCommandPack);
    expect(composition.presentationCommandPack).toBeInstanceOf(SharedSurfacePresentationCommandPack);
    expect(composition.taskControlCommandPack).toBeInstanceOf(SharedSurfaceTaskControlCommandPack);
    // Free-text natural packs are not wired (agent-first + slash only)
    expect(composition).not.toHaveProperty('taskVariationCommandPack');
    expect(composition).not.toHaveProperty('naturalMeshCommandPack');
    expect(composition).not.toHaveProperty('sessionCommandPack');
  });

  it('preserves injected parser and channel services', async () => {
    const parser = new ChannelCommandParser();
    const channelMeshService = new ZavorthChannelMeshService();
    const channelActionService = new ZavorthChannelActionService({
      channelMeshService,
    });

    const composition = await buildSharedSurfaceCommandServiceComposition({
      runtimeDiagnostics: asPartial({ writeSnapshot: jest.fn(() => ({})) }),
      parser,
      channelMeshService,
      channelActionService,
    });

    expect(composition.parser).toBe(parser);
    expect(composition.channelMeshService).toBe(channelMeshService);
    expect(composition.channelActionService).toBe(channelActionService);
    expect(composition.integrationCommandPack).toBeDefined();
  });
});

