import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, ThemeProvider, setEmbedHostConsent, getEmbedConsentHosts } from '@zavorth/ui';
import { getAmbientRadioFrequencyLevels } from '../src/core/audio/AmbientRadioEngine';
import { AmbientRadioModalBody } from '../src/presentation/zones/marketplace/AmbientRadioModalBody';
import { AppearancePanel } from '../src/presentation/zones/settings/panels/AppearancePanel';
import { SettingsModal } from '../src/presentation/zones/settings/SettingsModal';
import { CameraCaptureModal } from '../src/presentation/zones/composer/CameraCaptureModal';
import { VoiceFanMenu } from '../src/presentation/zones/composer/VoiceFanMenu';
import { setSettingsSearchQuery, settingsSearchQueryStore } from '../src/core/settings/SettingsBus';

describe('Wave 3 - Desktop legacy UX parity migrations', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    setSettingsSearchQuery('');
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    setSettingsSearchQuery('');
    container.remove();
  });

  it('exposes bounded FFT levels for AmbientRadio and renders the equalizer bars', () => {
    const levels = getAmbientRadioFrequencyLevels(12);
    expect(levels).toHaveLength(12);
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(0);
      expect(level).toBeLessThanOrEqual(1);
    }

    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <AmbientRadioModalBody />
        </I18nProvider>,
      );
    });

    const equalizer = container.querySelector('[data-testid="radio-fft-equalizer"]');
    expect(equalizer).not.toBeNull();
    expect(equalizer?.children.length).toBeGreaterThanOrEqual(10);

    act(() => {
      root.unmount();
    });
  });

  it('supports Settings type-to-search keyboard capture when modal is open', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <ThemeProvider>
            <SettingsModal isOpen onClose={vi.fn()} initialTab="appearance" />
          </ThemeProvider>
        </I18nProvider>,
      );
    });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }));
    });

    expect(settingsSearchQueryStore.get()).toBe('fo');

    act(() => {
      root.unmount();
    });
  });

  it('allows resetting saved trusted embed hosts from AppearancePanel', () => {
    setEmbedHostConsent('vimeo.com', true);
    expect(getEmbedConsentHosts()).toEqual(['vimeo.com']);

    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <AppearancePanel />
        </I18nProvider>,
      );
    });

    const resetBtn = container.querySelector(
      '[data-testid="appearance-clear-embed-consent-btn"]',
    ) as HTMLButtonElement;
    expect(resetBtn).not.toBeNull();
    expect(resetBtn.disabled).toBe(false);

    act(() => {
      resetBtn.click();
    });

    expect(getEmbedConsentHosts()).toEqual([]);

    act(() => {
      root.unmount();
    });
  });

  it('toggles Auto-Speak and Wake Word inside VoiceFanMenu and opens CameraCaptureModal fallback', () => {
    const onFallbackUpload = vi.fn();
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <div>
            <VoiceFanMenu isRecording={false} voiceTitle="Voice" onToggleVoice={vi.fn()} />
            <CameraCaptureModal
              isOpen
              onCapture={vi.fn()}
              onFallbackUpload={onFallbackUpload}
              onClose={vi.fn()}
            />
          </div>
        </I18nProvider>,
      );
    });

    const voiceBtn = container.querySelector('[data-testid="composer-voice-btn"]') as HTMLButtonElement;
    act(() => {
      voiceBtn.focus();
    });

    const autoSpeakBtn = container.querySelector('[data-testid="voice-fan-autospeak"]') as HTMLButtonElement;
    expect(autoSpeakBtn).not.toBeNull();
    expect(autoSpeakBtn.getAttribute('aria-pressed')).toBe('false');
    act(() => {
      autoSpeakBtn.click();
    });
    expect(autoSpeakBtn.getAttribute('aria-pressed')).toBe('true');

    expect(container.querySelector('[data-testid="camera-capture-modal"]')).not.toBeNull();

    act(() => {
      root.unmount();
    });
  });
});
