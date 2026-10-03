import './island.css';

import { useEffect, useRef } from 'react';
import type { IslandMode as DesktopIslandMode, IslandStatePayload } from '@/store/island-types';
import { State } from './core/state';
import { Island } from './island/island';

export function IslandApp() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const islandRef = useRef<Island | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    State.loadTasks();

    const island = new Island(container);
    islandRef.current = island;
    island.launch();

    const desktopIsland = window.zavorthDesktop?.island;

    const offState = desktopIsland?.onState?.((payload: IslandStatePayload) => {
      if (payload.approvalRequest) {
        State.pendingApproval = {
          requestId: payload.approvalRequest.requestId || payload.approvalRequest.id,
          sessionId: payload.approvalRequest.sessionId || '',
          tool: 'execute_command',
          command: payload.approvalRequest.command,
          description: payload.approvalRequest.description,
          serverRequestId: payload.approvalRequest.serverRequestId,
        };
        State.isPinned = true;
        island.alert('approval');
      } else {
        State.pendingApproval = null;
        State.isPinned = false;
      }

      const SUBAGENT_PALETTE = ['#A78BFA', '#38BDF8', '#F472B6', '#34D399', '#FBBF24', '#FB7185'];

      if (payload.subagents) {
        const subIds = new Set(payload.subagents.map((s) => s.id));
        // Retain session_main and currently active subagents from the harness
        State.tasks = State.tasks.filter((t) => t.id === 'session_main' || subIds.has(t.id));

        payload.subagents.forEach((sub, idx) => {
          const existing = State.tasks.find((t) => t.id === sub.id);
          const botState =
            sub.status === 'running'
              ? 'working'
              : sub.status === 'completed'
                ? 'finished'
                : sub.status === 'failed'
                  ? 'error'
                  : 'idle';
          if (existing) {
            existing.state = botState;
            existing.statusText = sub.currentTool ? `Running ${sub.currentTool}` : undefined;
            if (sub.currentTool && existing.steps[existing.steps.length - 1] !== sub.currentTool) {
              State.appendStep(sub.id, sub.currentTool);
            }
          } else {
            State.tasks.push({
              id: sub.id,
              name: sub.goal || `Subagent ${idx + 1}`,
              color: SUBAGENT_PALETTE[idx % SUBAGENT_PALETTE.length],
              state: botState,
              stepIndex: 0,
              steps: sub.currentTool ? [sub.currentTool] : [],
              source: 'subagent',
              isIntegration: true,
              role: 'Subagent',
              statusText: sub.currentTool ? `Running ${sub.currentTool}` : undefined,
            });
          }
        });
      }

      const mainTask = State.tasks.find((t) => t.id === 'session_main');
      if (mainTask) {
        if (payload.approvalRequest) {
          mainTask.state = 'approval';
          State.appendStep('session_main', payload.approvalRequest.command);
        } else if (payload.isBusy) {
          mainTask.state = 'working';
          if (mainTask.steps.length === 0) {
            State.appendStep('session_main', 'Synthesizing solution...');
          }
        } else if (payload.isAwaiting) {
          mainTask.state = 'thinking';
        } else {
          mainTask.state = 'idle';
        }
      }

      State.notify();
    });

    const offMode = desktopIsland?.onMode?.((nextMode: DesktopIslandMode) => {
      if (nextMode === 'panel' || nextMode === 'pinned') {
        island.expand(State.defaultView());
      } else if (nextMode === 'strip') {
        island.setMode('compact');
      }
    });

    const offHover = desktopIsland?.onHover?.((hovered: boolean) => {
      if (hovered && State.mode === 'hidden') {
        island.reveal();
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        island.collapse();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.code === 'Space' || e.key === ' ') &&
        (e.shiftKey || e.altKey)
      ) {
        e.preventDefault();
        if (State.mode === 'expanded') {
          island.collapse();
        } else {
          island.expand(State.defaultView());
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    desktopIsland?.sendControl?.({ type: 'ready' });

    return () => {
      offState?.();
      offMode?.();
      offHover?.();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return <div ref={containerRef} id="island-mount" style={{ width: '100%', height: '100%' }} />;
}
