import './island.css';

import { useEffect, useRef } from 'react';
import {
  dispatchSurfaceAction,
  islandModeStore,
  islandMoodStore,
  islandSurfaceStateStore,
  islandViewPayloadStore,
  islandViewStore,
  mailReadIdsStore,
} from '@/core/surfaces/FloatingSurfaceBus';
import type { IslandMode as DesktopIslandMode, IslandStatePayload } from '@/store/island-types';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { AgentExecutionTask } from './domain/AgentExecutionTask';
import { DockStore } from './domain/DockStateStore';
import type { DockViewType, SentinelMood } from './domain/types';
import { createVoiceCapture } from './domain/voice-capture';
import {
  applyVoiceDictationPhase,
  initialVoiceDictationViewState,
  pendingConsentScopesOf,
  type VoiceDictationPhaseEvent,
} from './domain/voice-dictation-state';
import { describeVoiceDictationNote } from './presentation/voice-dictation-copy';
import { ZavorthDockController } from './presentation/controllers/ZavorthDockController';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

const SUBAGENT_PALETTE = ['#A78BFA', '#38BDF8', '#F472B6', '#34D399', '#FBBF24', '#FB7185'];

export interface IslandAppProps {
  readonly standalone?: boolean;
}

export function IslandApp({ standalone = false }: IslandAppProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ZavorthDockController | null>(null);
  const voiceCaptureWanted = useRef(false);

  useEffect(() => {
    const mountContainer = mountRef.current;
    if (!mountContainer) return;

    if (standalone) {
      document.documentElement.setAttribute('data-surface', 'island');
    }

    controllerRef.current?.destroy();
    mountContainer.innerHTML = '';

    const controller = new ZavorthDockController(mountContainer, {
      onAction: (action, data) => {
        void dispatchSurfaceAction('island', action, data);
      },
      onModeChange: (nextMode) => {
        if (islandModeStore.get() !== nextMode) {
          islandModeStore.set(nextMode);
        }
      },
      onViewChange: (nextView) => {
        if (islandViewStore.get() !== nextView) {
          islandViewStore.set(nextView);
        }
      },
    });
    controllerRef.current = controller;
    if (typeof window !== 'undefined') {
      (window as unknown as { __islandController?: ZavorthDockController }).__islandController = controller;
    }

    const syncFromFloatingBus = () => {
      const mode = islandModeStore.get();
      const surfaceState = islandSurfaceStateStore.get();
      const view = islandViewStore.get() as DockViewType;
      const mood = islandMoodStore.get() as SentinelMood;
      const payload = islandViewPayloadStore.get();
      const rawMailItems =
        (payload as unknown as {
          mailItems?: readonly {
            id: string;
            from: string;
            subject: string;
            preview: string;
            receivedAt: string;
          }[];
        }).mailItems ?? [];
      const readIds = mailReadIdsStore.get();

      DockStore.moodOverride = mood === 'idle' ? null : mood;
      DockStore.systemNote = payload.detail || payload.title || null;
      DockStore.searchQuery = payload.query || '';
      DockStore.resultDetail = payload.detail || payload.title || '';
      DockStore.uploadProgress =
        typeof payload.progressPct === 'number'
          ? Math.max(0, Math.min(1, payload.progressPct / 100))
          : 0;
      DockStore.mailItems = rawMailItems.map((item) => ({
        ...item,
        read: readIds.includes(item.id),
      }));

      if (view === 'approval') {
        DockStore.pendingApproval = {
          requestId:
            payload.approvalId ||
            (payload as unknown as { requestId?: string }).requestId ||
            'approval-pending',
          sessionId: payload.sessionId || '',
          tool: 'execute_command',
          command: payload.title || payload.detail || 'Approval required',
          description: payload.detail,
        };
        DockStore.isPinned = true;
        controller.stateMachine.isPinned = true;
      } else {
        DockStore.isPinned = false;
        controller.stateMachine.isPinned = false;
      }

      if (surfaceState === 'hidden' && mode === 'hidden') {
        controller.stateMachine.forceHidden();
      } else if (mode === 'expanded') {
        controller.stateMachine.forceExpanded();
      } else if (mode === 'compact') {
        controller.stateMachine.forceCompact();
      } else {
        controller.stateMachine.triggerLaunch();
      }

      DockStore.setView(view);
      controller.syncViewsNow();
    };

    syncFromFloatingBus();

    const unsubMode = islandModeStore.subscribe(syncFromFloatingBus);
    const unsubSurface = islandSurfaceStateStore.subscribe(syncFromFloatingBus);
    const unsubView = islandViewStore.subscribe(syncFromFloatingBus);
    const unsubMood = islandMoodStore.subscribe(syncFromFloatingBus);
    const unsubPayload = islandViewPayloadStore.subscribe(syncFromFloatingBus);
    const unsubMailReads = mailReadIdsStore.subscribe(syncFromFloatingBus);

    const islandBridge = getSurfaceDesktopApi()?.island;
    const offState = islandBridge?.onState?.((rawPayload: unknown) => {
      const payload = rawPayload as IslandStatePayload;
      if (payload.approvalRequest) {
        DockStore.pendingApproval = {
          requestId: payload.approvalRequest.requestId || payload.approvalRequest.id,
          sessionId: payload.approvalRequest.sessionId || '',
          tool: 'execute_command',
          command: payload.approvalRequest.command,
          description: payload.approvalRequest.description,
          serverRequestId: payload.approvalRequest.serverRequestId,
          ...(payload.approvalRequest.diffSnippet
            ? { diffSnippet: payload.approvalRequest.diffSnippet }
            : {}),
        };
        DockStore.isPinned = true;
        controller.stateMachine.isPinned = true;
        controller.switchView('approval');
      } else {
        DockStore.pendingApproval = null;
        DockStore.isPinned = false;
        controller.stateMachine.isPinned = false;
      }

      if (payload.subagents) {
        const subagentTasks: AgentExecutionTask[] = payload.subagents.map((sub, idx) => {
          const taskState =
            sub.status === 'running'
              ? 'running'
              : sub.status === 'completed'
                ? 'finished'
                : sub.status === 'failed'
                  ? 'error'
                  : 'idle';

          return new AgentExecutionTask({
            id: sub.id,
            name: sub.goal || `Subagent ${idx + 1}`,
            color: SUBAGENT_PALETTE[idx % SUBAGENT_PALETTE.length],
            state: taskState,
            steps: sub.currentTool ? [sub.currentTool] : [],
            source: 'subagent',
            role: 'Subagent',
            statusText: sub.currentTool ? `Running ${sub.currentTool}` : undefined,
          });
        });

        DockStore.setSubagentTasks(subagentTasks);
      }

      if (payload.approvalRequest) {
        DockStore.updateTaskState('session_main', 'running', 'Awaiting operator approval');
        DockStore.appendTaskStep('session_main', payload.approvalRequest.command);
      } else if (payload.isBusy) {
        DockStore.updateTaskState('session_main', 'running', 'Synthesizing solution...');
      } else if (payload.isAwaiting) {
        DockStore.updateTaskState('session_main', 'running', 'Reasoning next turn...');
      } else {
        DockStore.updateTaskState('session_main', 'idle', 'Standby / Ready');
      }

      if (payload.chatHistory) {
        DockStore.chatHistory = payload.chatHistory;
      }

      DockStore.moodOverride = payload.moodOverride ?? null;
      DockStore.liveDiff = payload.liveDiff ?? null;
      DockStore.planUsage = payload.planUsage ?? null;
      DockStore.notify();
      controller.syncViewsNow();
    });

    const offMode = islandBridge?.onMode?.((rawMode: unknown) => {
      const nextMode = rawMode as DesktopIslandMode;
      if (nextMode === 'panel' || nextMode === 'pinned') {
        controller.stateMachine.forceExpanded();
      } else if (nextMode === 'strip') {
        controller.stateMachine.forceCompact();
      }
      controller.syncViewsNow();
    });

    const offHover = islandBridge?.onHover?.((hovered: boolean) => {
      if (hovered && controller.stateMachine.state === 'hidden') {
        controller.stateMachine.reveal();
        controller.syncViewsNow();
      }
    });

    const desktopSurfaceApi = getSurfaceDesktopApi();
    const voiceBridge = desktopSurfaceApi?.voice;
    let voiceView = initialVoiceDictationViewState();
    const voiceCapture = voiceBridge
      ? createVoiceCapture({
          onFrame: (bytes) => {
            if (!voiceCaptureWanted.current) return;
            voiceBridge.pushFrame(bytes);
          },
          requestPermission: async () => desktopSurfaceApi?.requestMicrophoneAccess?.(),
          onError: (error) => {
            rendererLogger.error('[island] voice capture failed:', error);
          },
        })
      : null;

    const offVoiceCommand = voiceBridge?.onCommand?.((command) => {
      voiceCaptureWanted.current = command === 'start';
      if (command === 'start') {
        void voiceCapture
          ?.start()
          .then(() => {
            if (!voiceCaptureWanted.current) {
              voiceCapture?.stop();
            }
          })
          .catch((error: unknown) => {
            rendererLogger.error('[island] voice capture could not start:', error);
          });
        return;
      }
      voiceCapture?.stop();
    });

    const offVoiceEvent = voiceBridge?.onEvent?.((rawEvent: unknown) => {
      const event = rawEvent as VoiceDictationPhaseEvent;
      voiceView = applyVoiceDictationPhase(voiceView, event);
      DockStore.voiceLevel = voiceView.level;
      DockStore.systemNote = describeVoiceDictationNote(voiceView.note);
      DockStore.voiceConsentScopes = pendingConsentScopesOf(voiceView.note);
      DockStore.notify();
      if (event.phase === 'listening') {
        controller.switchView('note');
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        controller.collapse();
      } else if (
        (event.ctrlKey || event.metaKey) &&
        (event.code === 'Space' || event.key === ' ') &&
        (event.shiftKey || event.altKey)
      ) {
        event.preventDefault();
        if (controller.stateMachine.state === 'expanded') {
          controller.collapse();
        } else {
          controller.stateMachine.forceExpanded();
        }
        controller.syncViewsNow();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    islandBridge?.sendControl?.({ type: 'ready' });

    return () => {
      if (standalone) {
        document.documentElement.removeAttribute('data-surface');
      }
      unsubMode();
      unsubSurface();
      unsubView();
      unsubMood();
      unsubPayload();
      unsubMailReads();
      offState?.();
      offMode?.();
      offHover?.();
      offVoiceCommand?.();
      offVoiceEvent?.();
      voiceCaptureWanted.current = false;
      voiceCapture?.stop();
      window.removeEventListener('keydown', handleKeyDown);
      controller.destroy();
      mountContainer.innerHTML = '';
      if (typeof window !== 'undefined') {
        delete (window as unknown as { __islandController?: ZavorthDockController }).__islandController;
      }
    };
  }, [standalone]);

  return (
    <div
      ref={mountRef}
      id="island-mount"
      data-testid="floating-surface-island"
      className={standalone ? 'z-dock-host-standalone' : 'z-dock-host-embedded'}
    />
  );
}
