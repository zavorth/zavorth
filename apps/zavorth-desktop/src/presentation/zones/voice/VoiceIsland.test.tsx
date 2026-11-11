import { beforeEach, describe, expect, it, vi } from 'vitest';

import { publishVoicePhase, resetVoiceIsland } from '@/core/voice/VoiceIslandStore';
import { renderSurface } from '@/test-support/renderSurface';

import { VoiceIsland } from './VoiceIsland';

const grantVoiceConsent = vi.fn(async (_scope: string) => true);
const endVoiceCapture = vi.fn();

vi.mock('@/core/voice/VoiceDictationController', () => ({
  endVoiceCapture: () => endVoiceCapture(),
  grantVoiceConsent: (scope: string) => grantVoiceConsent(scope),
  toggleVoiceDictation: vi.fn(),
  canDictate: () => true,
  startVoiceDictation: vi.fn(),
  stopVoiceDictation: vi.fn(),
}));

describe('voice island', () => {
  beforeEach(() => {
    resetVoiceIsland();
    grantVoiceConsent.mockClear();
    endVoiceCapture.mockClear();
  });

  it('says nothing while the island is silent', async () => {
    const surface = await renderSurface(<VoiceIsland />);

    expect(surface.text()).toBe('');

    await surface.unmount();
  });

  it('says it is listening while the operator speaks', async () => {
    publishVoicePhase({ phase: 'listening' });
    const surface = await renderSurface(<VoiceIsland />);

    expect(surface.text()).toContain('Listening…');
    expect(surface.find('[role="meter"]')).not.toBeNull();
    expect(surface.find('[aria-live="polite"]')?.textContent).toBe('Listening…');

    await surface.unmount();
  });

  it('draws the level the runtime measured', async () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({ phase: 'waveform', energy: 0.5 });
    const surface = await renderSurface(<VoiceIsland />);

    expect(surface.find('[role="meter"]')?.getAttribute('aria-valuenow')).toBe('50');

    await surface.unmount();
  });

  it('shows what was heard', async () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({ phase: 'transcript', text: 'ship the release' });
    const surface = await renderSurface(<VoiceIsland />);

    expect(surface.text()).toContain('ship the release');

    await surface.unmount();
  });

  it('writes the transcript character by character', async () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({ phase: 'transcript', text: 'ship it' });
    const surface = await renderSurface(<VoiceIsland />);

    const characters = surface.findAll('p span');
    expect(characters.length).toBeGreaterThan(0);
    expect(
      characters.some((character) => (character as HTMLElement).style.opacity === '0'),
    ).toBe(true);

    await surface.unmount();
  });

  it('ends the capture when the operator asks for it', async () => {
    publishVoicePhase({ phase: 'listening' });
    const surface = await renderSurface(<VoiceIsland />);

    const stop = surface.findAll('button').find((button) => button.textContent === 'Stop dictation');
    expect(stop).toBeDefined();

    await surface.click(stop as Element);

    expect(endVoiceCapture).toHaveBeenCalledTimes(1);

    await surface.unmount();
  });

  it('asks for the permission the runtime wants', async () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({
      phase: 'result',
      status: 'consent-denied',
      transcript: null,
      error: null,
      pendingConsentScopes: ['voice-paste-external'],
    });
    const surface = await renderSurface(<VoiceIsland />);

    expect(surface.text()).toContain('Write the dictated text into the focused app');

    const allow = surface.findAll('button').find((button) => button.textContent === 'Allow');
    expect(allow).toBeDefined();

    await surface.click(allow as Element);

    expect(grantVoiceConsent).toHaveBeenCalledWith('voice-paste-external');

    await surface.unmount();
  });

  it('says what the dictation did', async () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({
      phase: 'result',
      status: 'completed',
      transcript: null,
      error: null,
      pendingConsentScopes: [],
    });
    const surface = await renderSurface(<VoiceIsland />);

    const toast = surface.find('[role="status"]');
    expect(toast?.textContent).toContain('Pasted into the focused field.');

    await surface.unmount();
  });

  it('keeps the words of a failure the runtime owns', async () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({
      phase: 'result',
      status: 'failed',
      transcript: null,
      error: 'no model configured - configure this',
      pendingConsentScopes: [],
    });
    const surface = await renderSurface(<VoiceIsland />);

    const alert = surface.find('[role="alert"]');
    expect(alert?.textContent).toContain('no model configured - configure this');

    await surface.unmount();
  });

  it('names the island for the screen readers', async () => {
    publishVoicePhase({ phase: 'listening' });
    const surface = await renderSurface(<VoiceIsland />);

    expect(surface.find('section')?.getAttribute('aria-label')).toBe('Voice dictation');

    await surface.unmount();
  });
});
