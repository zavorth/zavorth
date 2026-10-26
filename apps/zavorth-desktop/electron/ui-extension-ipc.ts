import { ipcMain } from 'electron';
import { UiExtensionRegistry } from '../../../src/domain/surface/ui-extensions/UiExtensionRegistry.js';
import type { UiExtensionDescriptor, UiExtensionSlot } from '../../../src/contracts/ui/UiExtensionContract.js';

export function registerUiExtensionIpc(): void {
  ipcMain.handle('zavorth:ui-extensions:list', async () => {
    return UiExtensionRegistry.getInstance().listAll();
  });

  ipcMain.handle(
    'zavorth:ui-extensions:register',
    async (_event, descriptor: UiExtensionDescriptor) => {
      UiExtensionRegistry.getInstance().register(descriptor);
      return { ok: true, id: descriptor.id };
    },
  );

  ipcMain.handle('zavorth:ui-extensions:unregister', async (_event, extensionId: string) => {
    const success = UiExtensionRegistry.getInstance().unregister(extensionId);
    return { ok: success, id: extensionId };
  });

  ipcMain.on(
    'ui:extension_failed',
    (_event, payload: { id: string; slot: UiExtensionSlot; error: string }) => {
      UiExtensionRegistry.getInstance().recordFailure(
        payload.id,
        payload.slot,
        new Error(payload.error),
      );
    },
  );
}
