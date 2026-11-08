import { ScreenCoordinates } from '../../domain/value-objects/ScreenCoordinates.js';
import { CompanionSessionAggregate } from '../../domain/aggregates/CompanionSessionAggregate.js';
import { ICompanionWindowPort } from '../ports/ICompanionWindowPort.js';
import { ICompanionSessionStorePort } from '../ports/ICompanionSessionStorePort.js';

export interface SummonCompanionCommand {
  readonly coordinates: ScreenCoordinates;
  readonly mode: 'voice' | 'text';
}

/**
 * Use case to summon the companion surface adjacent to the cursor coordinates.
 */
export class SummonCompanionUseCase {
  constructor(
    private readonly windowPort: ICompanionWindowPort,
    private readonly sessionStore: ICompanionSessionStorePort
  ) {}

  public async execute(command: SummonCompanionCommand): Promise<CompanionSessionAggregate> {
    let session = await this.sessionStore.getCurrentActiveSession();
    if (!session) {
      session = CompanionSessionAggregate.createNew();
    }

    if (command.mode === 'voice') {
      session.summonInVoiceMode(command.coordinates);
    } else {
      session.summonInTextMode(command.coordinates);
    }

    await this.sessionStore.save(session);
    await this.windowPort.showAtCoordinates(command.coordinates);

    return session;
  }
}
