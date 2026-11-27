import { useStore } from '@nanostores/react';
import { QuickEntryApp } from '@/app/quick-entry/quick-entry-app';
import type { QuickEntrySessionOption } from '@/app/quick-entry/quick-entry-state';
import {
  dispatchSurfaceAction,
  getOrCreateFloatingSurface,
  hideFloatingSurface,
  quickEntryConnectedStore,
  quickEntrySessionsStore,
  quickEntrySurfaceStateStore,
  quickEntryTargetStore,
  submitQuickEntryPrompt,
} from '@/core/surfaces/FloatingSurfaceBus';
import { gatewayStatusStore } from '@/core/shell/LayoutBus';
import { gatewaySessionsStore } from '@/core/gateway/GatewayStores';

export interface DesktopQuickEntrySurfaceProps {
  readonly standalone?: boolean;
}

export function DesktopQuickEntrySurface({ standalone = false }: DesktopQuickEntrySurfaceProps) {
  const surfaceState = useStore(quickEntrySurfaceStateStore);
  const target = useStore(quickEntryTargetStore);
  const pushedConnected = useStore(quickEntryConnectedStore);
  const pushedSessions = useStore(quickEntrySessionsStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const gatewaySessions = useStore(gatewaySessionsStore);

  if (!standalone && surfaceState === 'hidden') return null;

  const connected = standalone ? pushedConnected : gatewayStatus.connected || pushedConnected;
  const sessionSource = gatewaySessions.length > 0 ? gatewaySessions : pushedSessions;
  const sessionOptions: QuickEntrySessionOption[] = sessionSource.map((session) => {
    const title =
      'title' in session && typeof session.title === 'string' && session.title
        ? session.title
        : 'name' in session && typeof session.name === 'string' && session.name
          ? session.name
          : session.id;
    return {
      id: session.id,
      title,
    };
  });

  const handleDismiss = async () => {
    if (standalone) {
      await dispatchSurfaceAction('quick-entry', 'quick-entry-dismiss');
      getOrCreateFloatingSurface('quick-entry').restore('hidden');
      quickEntrySurfaceStateStore.set('hidden');
      return;
    }
    hideFloatingSurface('quick-entry');
  };

  const handleSubmit = async ({ text, target: nextTarget }: { text: string; target: string }) => {
    const cleanText = text.trim();
    if (!cleanText || !connected) return false;
    quickEntryTargetStore.set(nextTarget);

    if (standalone) {
      const result = await dispatchSurfaceAction('quick-entry', 'quick-entry-submit', {
        text: cleanText,
        target: nextTarget,
      });
      if (!result.ok) {
        return false;
      }
      getOrCreateFloatingSurface('quick-entry').restore('hidden');
      quickEntrySurfaceStateStore.set('hidden');
      return true;
    }

    return submitQuickEntryPrompt(cleanText, nextTarget);
  };

  return (
    <QuickEntryApp
      connected={connected}
      onDismiss={() => void handleDismiss()}
      onSubmit={handleSubmit}
      onTargetChange={(nextTarget) => quickEntryTargetStore.set(nextTarget)}
      sessions={sessionOptions}
      standalone={standalone}
      target={target}
    />
  );
}
