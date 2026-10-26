import {
  CollectionInstaller,
  RecipeRunner,
} from '../../../../src/domain/platform-ecosystem/platform/collections/CollectionInstaller.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('CollectionInstaller', () => {
  it('installs all packages resolved from a platform collection', async () => {
    const install = jest.fn(async () => true);
    const installer = new CollectionInstaller({
      registryClient: asPartial({ install }),
      platformRegistryService: asPartial({
        buildSnapshot: () => ({
          selectedCollection: {
            id: 'collection:ui-debug',
            entryIds: ['skill:playwright-interactive', 'mcp:playwright'],
            missingCount: 0,
          },
        }),
      }),
    });

    await expect(installer.installCollection('ui-debug')).resolves.toEqual(
      expect.objectContaining({
        collectionId: 'collection:ui-debug',
        installedCount: 2,
      }),
    );
    expect(install).toHaveBeenCalledTimes(2);
  });

  it('runs install steps in a recipe and keeps manual steps explicit', async () => {
    const install = jest.fn(async () => true);
    const runner = new RecipeRunner({
      installer: asPartial({
        installCollection: jest.fn(async () => ({
          collectionId: 'collection:ui-debug',
          resolvedPackageIds: ['skill:playwright-interactive'],
          installedCount: 1,
          missingCount: 0,
        })),
      }),
      registryClient: asPartial({ install }),
    });

    await expect(runner.runRecipe({
      id: 'ui-debug-onboarding',
      applySteps: [
        { action: 'install_pkg', target: 'collection:ui-debug' },
        { action: 'install_pkg', target: 'mcp:playwright' },
        { action: 'configure_env', target: 'PLAYWRIGHT_BROWSERS_PATH' },
      ],
    })).resolves.toEqual(
      expect.objectContaining({
        recipeId: 'ui-debug-onboarding',
        appliedSteps: 2,
        manualSteps: ['configure_env:PLAYWRIGHT_BROWSERS_PATH'],
      }),
    );
    expect(install).toHaveBeenCalledWith('mcp:playwright');
  });
});
