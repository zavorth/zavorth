import { CompanionSessionAggregate } from '../../domain/aggregates/CompanionSessionAggregate.js';
import { ICompanionScreenCapturePort } from '../ports/ICompanionScreenCapturePort.js';
import { ICompanionSessionStorePort } from '../ports/ICompanionSessionStorePort.js';

/**
 * Use case to capture the current active display into an in-memory artifact
 * and attach it to the companion session without touching persistent disk.
 */
export class CaptureActiveScreenUseCase {
  constructor(
    private readonly capturePort: ICompanionScreenCapturePort,
    private readonly sessionStore: ICompanionSessionStorePort
  ) {}

  public async execute(): Promise<CompanionSessionAggregate> {
    const session = await this.sessionStore.getCurrentActiveSession();
    if (!session) {
      throw new Error('No active companion session found to attach screen capture to.');
    }

    const captureResult = await this.capturePort.captureActiveDisplay();
    session.attachScreenCapture(captureResult.buffer, captureResult.thumbnailDataUrl);

    await this.sessionStore.save(session);
    return session;
  }
}
