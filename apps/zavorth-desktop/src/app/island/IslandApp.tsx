import './island.css';

import { useEffect, useRef } from 'react';
import type { IslandMode as DesktopIslandMode, IslandStatePayload } from '@/store/island-types';
import { AgentExecutionTask } from './domain/AgentExecutionTask';
import { DockStore } from './domain/DockStateStore';
import { createVoiceCapture } from './domain/voice-capture';
import {
  applyVoiceDictationPhase,
  initialVoiceDictationViewState,
  pendingConsentScopesOf,
} from './domain/voice-dictation-state';
import { describeVoiceDictationNote } from './presentation/voice-dictation-copy';
import { ZavorthDockController } from './presentation/controllers/ZavorthDockController';

const SUBAGENT_PALETTE = ['#A78BFA', '#38BDF8', '#F472B6', '#34D399', '#FBBF24', '#FB7185'];

export function IslandApp() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ZavorthDockController | null>(null);
  /** Whether a capture is wanted right now, regardless of the messages. */
  const voiceCaptureWanted = useRef(false);

  useEffect(() => {
    const mountContainer = mountRef.current;
    if (!mountContainer) return;

    controllerRef.current?.destroy();
    mountContainer.innerHTML = '';

    const controller = new ZavorthDockController(mountContainer);
    controllerRef.current = controller;
    if (typeof window !== 'undefined') {
      (window as unknown as { __islandController?: ZavorthDockController }).__islandController = controller;
    }
    controller.stateMachine.triggerLaunch();

    const desktopBridge = window.zavorthDesktop?.island;

    const offState = desktopBridge?.onState?.((payload: IslandStatePayload) => {
      // 1. Process HITL Approval Request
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

      // 2. Map Dynamic Subagent Ensembles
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

      // 3. Update Primary Orchestrator (Zavorth)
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

      // 4. Mirror the active chat transcript into the dock prompt view.
      // Entry shape matches PromptChatMessage (id/role/content, optional
      // model on assistant rows) — the assignment needs no field picking.
      if (payload.chatHistory) {
        DockStore.chatHistory = payload.chatHistory;
      }

      // 5. Sentinel mood override — the main window flags a provider rate
      // limit on the active session's latest failed turn; anything newer
      // clears the override back to the derived mood.
      DockStore.moodOverride = payload.moodOverride ?? null;

      // 6. Live diff footprint of the active turn — aggregated inline diffs
      // the gateway reported on mutating tool.complete events; clears when a
      // new turn starts.
      DockStore.liveDiff = payload.liveDiff ?? null;

      // 7. Plan saturation (only real runtime data: rate-limit state today —
      // the backend exposes no token-quota window, so null when idle).
      DockStore.planUsage = payload.planUsage ?? null;

      DockStore.notify();
    });

    const offMode = desktopBridge?.onMode?.((nextMode: DesktopIslandMode) => {
      if (nextMode === 'panel' || nextMode === 'pinned') {
        controller.stateMachine.forceExpanded();
      } else if (nextMode === 'strip') {
        controller.stateMachine.forceCompact();
      }
    });

    const offHover = desktopBridge?.onHover?.((hovered: boolean) => {
      if (hovered && controller.stateMachine.state === 'hidden') {
        controller.stateMachine.reveal();
      }
    });

    // VOICE DICTATION — the island owns the microphone because the browser
    // is the only place one can be opened; the main process owns the
    // decision. The island never decides what the dictation means: it
    // captures what the operator says and shows what was heard.
    const voiceBridge = window.zavorthDesktop?.voice;
    /** What the island draws about the dictation. */
    let voiceView = initialVoiceDictationViewState();
    const voiceCapture = voiceBridge
      ? createVoiceCapture({
          onFrame: bytes => {
            // A frame of a capture that already ended belongs to no
            // dictation, so it is dropped instead of leaking into the next
            // one.
            if (!voiceCaptureWanted.current) {
              return;
            }
            voiceBridge.pushFrame(bytes);
          },
          requestPermission: () => window.zavorthDesktop?.requestMicrophoneAccess?.(),
          onError: error => {
            console.error('[island] voice capture failed:', error);
          },
        })
      : null;

    const offVoiceCommand = voiceBridge?.onCommand?.(command => {
      // The capture follows the INTENDED state, not the order of the
      // messages: opening a microphone is asynchronous, so a "stop" that
      // arrives while the microphone is still opening would otherwise be
      // lost and leave the microphone open after the dictation ended.
      voiceCaptureWanted.current = command === 'start';

      if (command === 'start') {
        void voiceCapture
          ?.start()
          .then(() => {
            // The dictation may have ended while the microphone was
            // opening.
            if (!voiceCaptureWanted.current) {
              voiceCapture?.stop();
            }
          })
          .catch((error: unknown) => {
            console.error('[island] voice capture could not start:', error);
          });
        return;
      }

      voiceCapture?.stop();
    });

    const offVoiceEvent = voiceBridge?.onEvent?.((event) => {
      // The island never decides what the dictation means: it applies the
      // phase to the state it draws and says what it has to say.
      voiceView = applyVoiceDictationPhase(voiceView, event);
      DockStore.voiceLevel = voiceView.level;
      DockStore.systemNote = describeVoiceDictationNote(voiceView.note);
      DockStore.voiceConsentScopes = pendingConsentScopesOf(voiceView.note);
      DockStore.notify();

      if (event.phase === 'listening') {
        // The dictation has a home in the island: the note view is where the
        // waveform and the transcript live. The island's presence stays the
        // operator's choice -- the dictation never opens a surface by itself.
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
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    desktopBridge?.sendControl?.({ type: 'ready' });

    return () => {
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
  }, []);

  return <div ref={mountRef} id="island-mount" style={{ width: '100%', height: '100%' }} />;
}
