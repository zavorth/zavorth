import type { MissionLedgerState } from '../../domain/mission/MissionLedgerAggregate';
import type { WorkspaceSessionEntry } from '../../domain/mission/WorkspaceSessionDirectory';

export interface MissionPersistencePort {
  saveMission(state: MissionLedgerState): Promise<void>;
  loadMission(missionId: string): Promise<MissionLedgerState | null>;
  listMissions(): Promise<readonly WorkspaceSessionEntry[]>;
  deleteMission(missionId: string): Promise<void>;
}
