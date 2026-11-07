import type { MissionPersistencePort } from '../ports/MissionPersistencePort';
import { MissionLedgerAggregate } from '../../domain/mission/MissionLedgerAggregate';

export class SwitchActiveSessionUseCase {
  constructor(private readonly persistence: MissionPersistencePort) {}

  public async execute(missionId: string): Promise<MissionLedgerAggregate | null> {
    const state = await this.persistence.loadMission(missionId);
    if (!state) return null;
    return new MissionLedgerAggregate(state);
  }
}

export class CreateNewMissionUseCase {
  constructor(private readonly persistence: MissionPersistencePort) {}

  public async execute(title?: string, modelId?: string): Promise<MissionLedgerAggregate> {
    const aggregate = new MissionLedgerAggregate({
      title: title ?? 'New Sovereign Mission',
      activeModelId: modelId ?? 'gemini-2.5-pro',
    });
    await this.persistence.saveMission(aggregate.state);
    return aggregate;
  }
}
