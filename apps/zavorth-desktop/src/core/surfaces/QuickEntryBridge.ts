import type { QuickEntrySessionOption } from '@zavorth/ui';
import { workspaceConnectionStatusStore } from '../gateway/IWorkspaceGatewayPort';
import { sessionsStore } from '../session/SessionBus';
import {
  quickEntryConnectedStore,
  quickEntrySessionsStore,
  setQuickEntrySubmitHandler,
} from './FloatingSurfaceBus';
import { runQuickEntrySubmit } from './SurfaceActionExecutor';
import { rendererLogger } from '../logging/rendererLogger.js';

const QUICK_ENTRY_SESSION_OPTIONS = 5;

function recentSessionOptions(): readonly QuickEntrySessionOption[] {
  return sessionsStore.get().slice(0, QUICK_ENTRY_SESSION_OPTIONS).map((session) => ({
    id: session.id,
    title: session.title.trim() || session.id,
  }));
}

export function startQuickEntryBridge(): () => void {
  const syncConnection = () =>
    quickEntryConnectedStore.set(workspaceConnectionStatusStore.get() === 'connected');
  const syncSessions = () => quickEntrySessionsStore.set(recentSessionOptions());
  syncConnection();
  syncSessions();
  const unsubscribeConnection = workspaceConnectionStatusStore.listen(syncConnection);
  const unsubscribeSessions = sessionsStore.listen(syncSessions);

  setQuickEntrySubmitHandler(async ({ text, target }) => {
    try {
      const delivered = await runQuickEntrySubmit(text, target);
      if (!delivered) {
        rendererLogger.error('[QuickEntryBridge] The Gateway rejected the Quick Entry prompt.');
      }
      return delivered;
    } catch (error: unknown) {
      rendererLogger.error('[QuickEntryBridge] Failed to deliver the Quick Entry prompt:', error);
      return false;
    }
  });

  return () => {
    unsubscribeConnection();
    unsubscribeSessions();
    setQuickEntrySubmitHandler(null);
  };
}
