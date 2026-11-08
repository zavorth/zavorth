import { describe, it, expect } from '@jest/globals';
import { SummonCompanionUseCase } from '../../../../../src/domain/surface/companion/application/use-cases/SummonCompanionUseCase.js';
import { InMemoryCompanionSessionStore } from '../../../../../src/domain/surface/companion/infrastructure/adapters/InMemoryCompanionSessionStore.js';
import { ICompanionWindowPort } from '../../../../../src/domain/surface/companion/application/ports/ICompanionWindowPort.js';
import { ScreenCoordinates, Dimension } from '../../../../../src/domain/surface/companion/domain/value-objects/ScreenCoordinates.js';

class MockWindowPort implements ICompanionWindowPort {
  public lastShownCoords: ScreenCoordinates | null = null;
  public visible: boolean = false;

  public async showAtCoordinates(coords: ScreenCoordinates): Promise<void> {
    this.lastShownCoords = coords;
    this.visible = true;
  }

  public async hide(): Promise<void> {
    this.visible = false;
  }

  public async setSize(_dim: Dimension): Promise<void> {}

  public isVisible(): boolean {
    return this.visible;
  }
}

describe('SummonCompanionUseCase', () => {
  it('should summon companion in voice mode and show window at coordinates', async () => {
    const windowPort = new MockWindowPort();
    const sessionStore = new InMemoryCompanionSessionStore();
    const useCase = new SummonCompanionUseCase(windowPort, sessionStore);

    const coords = new ScreenCoordinates(600, 400);
    const session = await useCase.execute({ coordinates: coords, mode: 'voice' });

    expect(session.getPhase()).toBe('summoned_listening');
    expect(windowPort.visible).toBe(true);
    expect(windowPort.lastShownCoords?.equals(coords)).toBe(true);

    const stored = await sessionStore.getCurrentActiveSession();
    expect(stored?.getId()).toBe(session.getId());
  });

  it('should summon companion in text mode and transition to composing', async () => {
    const windowPort = new MockWindowPort();
    const sessionStore = new InMemoryCompanionSessionStore();
    const useCase = new SummonCompanionUseCase(windowPort, sessionStore);

    const coords = new ScreenCoordinates(300, 200);
    const session = await useCase.execute({ coordinates: coords, mode: 'text' });

    expect(session.getPhase()).toBe('composing');
    expect(windowPort.visible).toBe(true);
  });
});
