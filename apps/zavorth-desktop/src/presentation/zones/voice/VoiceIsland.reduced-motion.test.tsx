import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { publishVoicePhase, resetVoiceIsland } from '@/core/voice/VoiceIslandStore';
import { renderSurface } from '@/test-support/renderSurface';

import { VoiceIsland } from './VoiceIsland';

/**
 * The environment answers the media query the way an operator who asked for
 * reduced motion would: the island has to believe it.
 */
const installReducedMotion = (): void => {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList) as typeof window.matchMedia;
};

describe('voice island with reduced motion', () => {
  beforeAll(() => {
    installReducedMotion();
  });

  beforeEach(() => {
    resetVoiceIsland();
  });

  it('shows the whole transcript at once', async () => {
    publishVoicePhase({ phase: 'listening' });
    publishVoicePhase({ phase: 'transcript', text: 'ship the release' });
    const surface = await renderSurface(<VoiceIsland />);

    const characters = surface.findAll('p span');
    expect(characters.length).toBeGreaterThan(0);
    expect(characters.every((character) => (character as HTMLElement).style.opacity !== '0')).toBe(
      true,
    );

    await surface.unmount();
  });
});
