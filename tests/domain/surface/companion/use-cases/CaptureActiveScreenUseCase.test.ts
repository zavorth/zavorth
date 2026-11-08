import { describe, it, expect } from '@jest/globals';
import { CaptureActiveScreenUseCase } from '../../../../../src/domain/surface/companion/application/use-cases/CaptureActiveScreenUseCase.js';
import {
  ICompanionScreenCapturePort,
  ScreenCaptureResult
} from '../../../../../src/domain/surface/companion/application/ports/ICompanionScreenCapturePort.js';
import { InMemoryCompanionSessionStore } from '../../../../../src/domain/surface/companion/infrastructure/adapters/InMemoryCompanionSessionStore.js';
import { CompanionSessionAggregate } from '../../../../../src/domain/surface/companion/domain/aggregates/CompanionSessionAggregate.js';
import { ScreenCoordinates } from '../../../../../src/domain/surface/companion/domain/value-objects/ScreenCoordinates.js';

class MockScreenCapturePort implements ICompanionScreenCapturePort {
  public async captureActiveDisplay(): Promise<ScreenCaptureResult> {
    return {
      buffer: Buffer.from('mock-png-bytes'),
      thumbnailDataUrl: 'data:image/png;base64,mockthumb',
      byteSize: 14,
      width: 1920,
      height: 1080,
    };
  }
}

describe('CaptureActiveScreenUseCase', () => {
  it('should capture screen and attach in-memory artifact to active session', async () => {
    const capturePort = new MockScreenCapturePort();
    const sessionStore = new InMemoryCompanionSessionStore();
    const session = CompanionSessionAggregate.createNew();
    session.summonInTextMode(new ScreenCoordinates(100, 100));
    await sessionStore.save(session);

    const useCase = new CaptureActiveScreenUseCase(capturePort, sessionStore);
    const updated = await useCase.execute();

    expect(updated.getAttachments()).toHaveLength(1);
    expect(updated.getAttachments()[0].kind).toBe('screen_capture');
    expect(updated.getAttachments()[0].thumbnailDataUrl).toBe('data:image/png;base64,mockthumb');
    expect(updated.getPhase()).toBe('composing');
  });

  it('should throw error when no active session exists', async () => {
    const capturePort = new MockScreenCapturePort();
    const sessionStore = new InMemoryCompanionSessionStore();
    const useCase = new CaptureActiveScreenUseCase(capturePort, sessionStore);

    await expect(useCase.execute()).rejects.toThrow('No active companion session found');
  });
});
