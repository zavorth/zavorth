import type { MissionPersistencePort } from '../../application/ports/MissionPersistencePort';
import type { MissionLedgerState } from '../../domain/mission/MissionLedgerAggregate';
import type { WorkspaceSessionEntry } from '../../domain/mission/WorkspaceSessionDirectory';
import { classifySessionGroup } from '../../domain/mission/WorkspaceSessionDirectory';

const SESSIONS_INDEX_KEY = 'zavorth_cockpit_sessions_index_v2';
const SESSION_DATA_PREFIX = 'zavorth_cockpit_mission_data_v2_';

export class LocalStorageMissionPersistenceAdapter implements MissionPersistencePort {
  public async saveMission(state: MissionLedgerState): Promise<void> {
    try {
      localStorage.setItem(`${SESSION_DATA_PREFIX}${state.missionId}`, JSON.stringify(state));

      const list = await this.listMissions();
      const existingIndex = list.findIndex((s) => s.id === state.missionId);

      const entry: WorkspaceSessionEntry = {
        id: state.missionId,
        title: state.title,
        createdAt: state.createdAt,
        lastActiveAt: state.updatedAt,
        turnCount: state.turns.length,
        modelId: state.activeModelId,
        hasPendingApprovals: false,
        group: classifySessionGroup(state.updatedAt),
      };

      const updated = existingIndex >= 0
        ? list.map((item, idx) => (idx === existingIndex ? entry : item))
        : [entry, ...list];

      localStorage.setItem(SESSIONS_INDEX_KEY, JSON.stringify(updated));
    } catch {
      // Local storage fallback
    }
  }

  public async loadMission(missionId: string): Promise<MissionLedgerState | null> {
    try {
      const raw = localStorage.getItem(`${SESSION_DATA_PREFIX}${missionId}`);
      if (!raw) return null;
      return JSON.parse(raw) as MissionLedgerState;
    } catch {
      return null;
    }
  }

  public async listMissions(): Promise<readonly WorkspaceSessionEntry[]> {
    try {
      const raw = localStorage.getItem(SESSIONS_INDEX_KEY);
      if (!raw) return [];
      return JSON.parse(raw) as WorkspaceSessionEntry[];
    } catch {
      return [];
    }
  }

  public async deleteMission(missionId: string): Promise<void> {
    try {
      localStorage.removeItem(`${SESSION_DATA_PREFIX}${missionId}`);
      const list = await this.listMissions();
      const filtered = list.filter((s) => s.id !== missionId);
      localStorage.setItem(SESSIONS_INDEX_KEY, JSON.stringify(filtered));
    } catch {
      // Local storage fallback
    }
  }
}
