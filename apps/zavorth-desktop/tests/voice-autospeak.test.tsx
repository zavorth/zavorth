// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  $voiceAutoSpeak,
  setVoiceAutoSpeak,
  shouldAutoNarrate,
} from '../src/core/voice/VoiceNarrationService';
import { VoiceFanMenu } from '../src/presentation/zones/composer/VoiceFanMenu';

/**
 * The composer's auto-speak toggle used to write a localStorage key that
 * nothing read. It now goes through the voice service, which the transcript
 * narration effect consults on every finished reply.
 */
describe('voice auto-speak wiring', () => {
  afterEach(() => {
    setVoiceAutoSpeak(false);
    vi.restoreAllMocks();
  });

  it('persists the preference and exposes it as state', () => {
    setVoiceAutoSpeak(true);
    expect($voiceAutoSpeak.get()).toBe(true);
    expect(localStorage.getItem('zavorth.composer.autoSpeak.v1')).toBe('1');

    setVoiceAutoSpeak(false);
    expect($voiceAutoSpeak.get()).toBe(false);
    expect(localStorage.getItem('zavorth.composer.autoSpeak.v1')).toBe('0');
  });

  it('narrates when either the global toggle or auto-speak is on', () => {
    expect(shouldAutoNarrate({ narrationEnabled: true, autoSpeak: false })).toBe(true);
    expect(shouldAutoNarrate({ narrationEnabled: false, autoSpeak: true })).toBe(true);
    expect(shouldAutoNarrate({ narrationEnabled: false, autoSpeak: false })).toBe(false);
  });

  it('the real fan menu toggle writes the shared preference', () => {
    setVoiceAutoSpeak(false);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() => {
        root.render(
          <I18nProvider locale="en">
            <VoiceFanMenu isRecording={false} voiceTitle="Dictate" onToggleVoice={vi.fn()} />
          </I18nProvider>,
        );
      });

      const mic = container.querySelector('[data-testid="composer-voice-btn"]') as HTMLButtonElement;
      expect(mic).toBeTruthy();

      const fan = container.querySelector('[data-testid="voice-fan-menu"]');
      // Fan opens on hover/focus of its wrapper; focus is deterministic in jsdom.
      act(() => {
        mic.focus();
      });
      expect(container.querySelector('[data-testid="voice-fan-autospeak"]')).toBeTruthy();

      const toggle = container.querySelector('[data-testid="voice-fan-autospeak"]') as HTMLButtonElement;
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      act(() => {
        toggle.click();
      });

      expect($voiceAutoSpeak.get()).toBe(true);
      expect(localStorage.getItem('zavorth.composer.autoSpeak.v1')).toBe('1');
      expect(container.querySelector('[data-testid="voice-fan-autospeak"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(fan).toBeNull();
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
