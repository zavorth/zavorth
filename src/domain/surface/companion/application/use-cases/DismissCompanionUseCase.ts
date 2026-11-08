import { ICompanionWindowPort } from '../ports/ICompanionWindowPort.js';
import { ICompanionVoiceDuplexPort } from '../ports/ICompanionVoiceDuplexPort.js';
import { ICompanionSessionStorePort } from '../ports/ICompanionSessionStorePort.js';

/**
 * Use case to dismiss the companion, stopping any active audio and hiding the window.
 */
export class DismissCompanionUseCase {
  constructor(
    private readonly windowPort: ICompanionWindowPort,
    private readonly voicePort: ICompanionVoiceDuplexPort,
    private readonly sessionStore: ICompanionSessionStorePort
  ) {}

  public async execute(): Promise<void> {
    const session = await this.sessionStore.getCurrentActiveSession();
    if (session) {
      session.dismiss();
      await this.sessionStore.save(session);
    }

    await this.voicePort.stopAudioCapture();
    await this.voicePort.stopSpeechPlayback();
    await this.windowPort.hide();
  }
}
