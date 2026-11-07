import { useState, useEffect, useCallback, useRef } from 'react';
import { MissionLedgerAggregate } from '../../domain/mission/MissionLedgerAggregate';
import type { WorkspaceSessionEntry, WorkspaceSessionDirectory } from '../../domain/mission/WorkspaceSessionDirectory';
import { filterSessionEntries, classifySessionGroup } from '../../domain/mission/WorkspaceSessionDirectory';
import type { AgentRuntimeEventBusPort } from '../ports/AgentRuntimeEventBusPort';
import type { MissionPersistencePort } from '../ports/MissionPersistencePort';
import { DispatchMissionPromptUseCase } from '../use-cases/DispatchMissionPromptUseCase';
import { createMissionId } from '../../domain/mission/MissionId';

export function useMissionLedgerStore(
  eventBus: AgentRuntimeEventBusPort,
  persistence: MissionPersistencePort,
) {
  const [activeLedger, setActiveLedger] = useState<MissionLedgerAggregate>(() => new MissionLedgerAggregate());
  const [directory, setDirectory] = useState<WorkspaceSessionDirectory>({
    sessions: [],
    collapsedGroups: [],
    filterQuery: '',
  });
  const [revision, setRevision] = useState(0);

  const activeLedgerRef = useRef(activeLedger);
  activeLedgerRef.current = activeLedger;

  const triggerUpdate = useCallback(() => {
    setRevision((r) => r + 1);
  }, []);

  // Load session index on mount
  useEffect(() => {
    let isMounted = true;
    void persistence.listMissions().then((list) => {
      if (!isMounted) return;
      if (list.length > 0) {
        setDirectory((prev) => ({ ...prev, sessions: list }));
        // Load the first session
        void persistence.loadMission(list[0].id).then((saved) => {
          if (saved && isMounted) {
            setActiveLedger(new MissionLedgerAggregate(saved));
          }
        });
      } else {
        // Create an initial mission
        const initial = new MissionLedgerAggregate({
          title: 'Welcome to Zavorth Cockpit',
          activeModelId: 'gemini-2.5-pro',
        });
        setActiveLedger(initial);
        void persistence.saveMission(initial.state);
        setDirectory((prev) => ({
          ...prev,
          sessions: [
            {
              id: initial.missionId,
              title: initial.state.title,
              createdAt: initial.state.createdAt,
              lastActiveAt: initial.state.updatedAt,
              turnCount: 0,
              modelId: initial.state.activeModelId,
              hasPendingApprovals: false,
              group: 'today',
            },
          ],
        }));
      }
    });

    return () => {
      isMounted = false;
    };
  }, [persistence]);

  // Subscribe to live events from AgentRuntimeEventBusPort
  useEffect(() => {
    const unsubscribe = eventBus.subscribe((event) => {
      const ledger = activeLedgerRef.current;
      if ('missionId' in event && event.missionId !== ledger.missionId) {
        return;
      }

      switch (event.type) {
        case 'thought_chunk': {
          ledger.updateStreamingThoughts(event.text, event.durationMs);
          triggerUpdate();
          break;
        }
        case 'content_chunk': {
          ledger.updateStreamingTurnContent(event.text);
          triggerUpdate();
          break;
        }
        case 'action_requested': {
          ledger.attachActionToCurrentTurn(event.action);
          triggerUpdate();
          break;
        }
        case 'action_completed': {
          triggerUpdate();
          break;
        }
        case 'turn_complete': {
          ledger.finalizeStreaming();
          triggerUpdate();
          void persistence.saveMission(ledger.state);
          break;
        }
        case 'stream_error': {
          ledger.finalizeStreaming();
          triggerUpdate();
          break;
        }
      }
    });

    return unsubscribe;
  }, [eventBus, persistence, triggerUpdate]);

  const dispatchPrompt = useCallback(
    async (prompt: string, modelId?: string, attachments?: readonly { readonly name: string; readonly uri: string }[]) => {
      const ledger = activeLedgerRef.current;
      const targetModel = modelId ?? ledger.state.activeModelId;
      const useCase = new DispatchMissionPromptUseCase(eventBus);
      await useCase.execute(ledger, prompt, targetModel, attachments);
      triggerUpdate();
      await persistence.saveMission(ledger.state);

      // Update directory
      setDirectory((prev) => {
        const existing = prev.sessions.findIndex((s) => s.id === ledger.missionId);
        const entry: WorkspaceSessionEntry = {
          id: ledger.missionId,
          title: ledger.state.title,
          createdAt: ledger.state.createdAt,
          lastActiveAt: Date.now(),
          turnCount: ledger.turns.length,
          modelId: targetModel,
          hasPendingApprovals: false,
          group: classifySessionGroup(Date.now()),
        };
        const updated = existing >= 0 ? prev.sessions.map((s, i) => (i === existing ? entry : s)) : [entry, ...prev.sessions];
        return { ...prev, sessions: updated };
      });
    },
    [eventBus, persistence, triggerUpdate],
  );

  const createNewMission = useCallback(
    async (title?: string) => {
      const newLedger = new MissionLedgerAggregate({
        missionId: createMissionId(),
        title: title ?? 'New Sovereign Mission',
        activeModelId: activeLedgerRef.current.state.activeModelId,
      });
      setActiveLedger(newLedger);
      triggerUpdate();
      await persistence.saveMission(newLedger.state);

      const entry: WorkspaceSessionEntry = {
        id: newLedger.missionId,
        title: newLedger.state.title,
        createdAt: newLedger.state.createdAt,
        lastActiveAt: newLedger.state.updatedAt,
        turnCount: 0,
        modelId: newLedger.state.activeModelId,
        hasPendingApprovals: false,
        group: 'today',
      };

      setDirectory((prev) => ({
        ...prev,
        sessions: [entry, ...prev.sessions],
      }));

      return newLedger;
    },
    [persistence, triggerUpdate],
  );

  const switchMission = useCallback(
    async (missionId: string) => {
      const saved = await persistence.loadMission(missionId);
      if (saved) {
        setActiveLedger(new MissionLedgerAggregate(saved));
        triggerUpdate();
      }
    },
    [persistence, triggerUpdate],
  );

  const deleteMission = useCallback(
    async (missionId: string) => {
      await persistence.deleteMission(missionId);
      setDirectory((prev) => ({
        ...prev,
        sessions: prev.sessions.filter((s) => s.id !== missionId),
      }));
      if (activeLedgerRef.current.missionId === missionId) {
        await createNewMission();
      }
    },
    [persistence, createNewMission],
  );

  const setFilterQuery = useCallback((query: string) => {
    setDirectory((prev) => ({ ...prev, filterQuery: query }));
  }, []);

  const toggleGroupCollapse = useCallback((group: WorkspaceSessionDirectory['collapsedGroups'][number]) => {
    setDirectory((prev) => {
      const exists = prev.collapsedGroups.includes(group);
      return {
        ...prev,
        collapsedGroups: exists ? prev.collapsedGroups.filter((g) => g !== group) : [...prev.collapsedGroups, group],
      };
    });
  }, []);

  const visibleSessions = filterSessionEntries(directory.sessions, directory.filterQuery);

  return {
    revision,
    activeLedger,
    missionId: activeLedger.missionId,
    title: activeLedger.state.title,
    turns: activeLedger.turns,
    isStreaming: activeLedger.isStreaming,
    activeModelId: activeLedger.state.activeModelId,
    directory,
    visibleSessions,
    dispatchPrompt,
    createNewMission,
    switchMission,
    deleteMission,
    setFilterQuery,
    toggleGroupCollapse,
    setActiveModel: (id: string) => {
      activeLedger.setActiveModel(id);
      triggerUpdate();
    },
  };
}

export type MissionLedgerStore = ReturnType<typeof useMissionLedgerStore>;
