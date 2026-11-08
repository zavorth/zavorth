import { describe, it, expect } from '@jest/globals';
import { DispatchCompanionPromptUseCase } from '../../../../../src/domain/surface/companion/application/use-cases/DispatchCompanionPromptUseCase.js';
import { InProcessCompanionHarnessAdapter } from '../../../../../src/domain/surface/companion/infrastructure/adapters/InProcessCompanionHarnessAdapter.js';
import { InMemoryCompanionSessionStore } from '../../../../../src/domain/surface/companion/infrastructure/adapters/InMemoryCompanionSessionStore.js';
import { ICompanionVoiceDuplexPort } from '../../../../../src/domain/surface/companion/application/ports/ICompanionVoiceDuplexPort.js';
import { CompanionSessionAggregate } from '../../../../../src/domain/surface/companion/domain/aggregates/CompanionSessionAggregate.js';
import { ScreenCoordinates } from '../../../../../src/domain/surface/companion/domain/value-objects/ScreenCoordinates.js';

class MockVoicePort implements ICompanionVoiceDuplexPort {
  public playedText: string | null = null;

  public async startAudioCapture(): Promise<void> {}
  public async stopAudioCapture(): Promise<void> {}
  public async playSpeechResponse(text: string): Promise<void> {
    this.playedText = text;
  }
  public async stopSpeechPlayback(): Promise<void> {}
}

describe('DispatchCompanionPromptUseCase', () => {
  it('should stream tokens from harness, complete turn, and optionally trigger duplex voice speech', async () => {
    const harnessPort = new InProcessCompanionHarnessAdapter();
    const voicePort = new MockVoicePort();
    const sessionStore = new InMemoryCompanionSessionStore();

    const session = CompanionSessionAggregate.createNew();
    session.summonInTextMode(new ScreenCoordinates(100, 100));
    await sessionStore.save(session);

    const useCase = new DispatchCompanionPromptUseCase(harnessPort, voicePort, sessionStore);

    const result = await useCase.execute({
      prompt: 'Explain durable execution',
      enableVoiceReply: true,
    });

    expect(result.getPhase()).toBe('completed');
    expect(result.getActiveResponse()).toBe('Response from Zavorth Central Agent Harness.');
    expect(voicePort.playedText).toBe('Response from Zavorth Central Agent Harness.');
  });

  it('should handle harness execution error cleanly', async () => {
    const failingHarness = new InProcessCompanionHarnessAdapter(async (_prompt, _att, callbacks) => {
      callbacks.onError(new Error('Central Agent Harness Failure: Out of token budget'));
    });
    const voicePort = new MockVoicePort();
    const sessionStore = new InMemoryCompanionSessionStore();

    const session = CompanionSessionAggregate.createNew();
    session.summonInTextMode(new ScreenCoordinates(100, 100));
    await sessionStore.save(session);

    const useCase = new DispatchCompanionPromptUseCase(failingHarness, voicePort, sessionStore);

    await expect(useCase.execute({ prompt: 'Fail please' })).rejects.toThrow('Out of token budget');
    expect(session.getPhase()).toBe('error');
    expect(session.getLastError()).toContain('Out of token budget');
  });
});
