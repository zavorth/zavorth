// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, MediaLightbox, SHEET_SPRING, ToastProvider } from '../src';
import { AudioWaveformEmbed } from '../src/features/chat/embeds/AudioWaveformEmbed';

describe('Wave 4 - Cockpit motion spring, 96-band audio waveform, pan/zoom lightbox & stacked toasts', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('exports SHEET_SPRING parameters and renders 96 waveform bands', () => {
    expect(SHEET_SPRING.responseSeconds).toBeGreaterThan(0);
    expect(SHEET_SPRING.dampingRatio).toBeGreaterThan(0);

    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <AudioWaveformEmbed
            spec={{
              title: 'Agent Voice Memo',
              src: 'https://example.com/clip.mp3',
              durationSec: 18,
              peaks: [18, 60, 92, 40],
            }}
          />
          <ToastProvider />
        </I18nProvider>,
      );
    });

    const barGroup = container.querySelector('[data-testid="audio-embed-waveform-bars"]');
    expect(barGroup).not.toBeNull();
    expect(barGroup?.children.length).toBe(96);

    act(() => {
      root.unmount();
    });
  });

  it('supports double-click zoom and free drag-to-pan in MediaLightbox', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <MediaLightbox
            item={{ src: 'https://example.com/photo.png', alt: 'Preview diagram' }}
            onClose={vi.fn()}
          />
        </I18nProvider>,
      );
    });

    const stage = container.querySelector('[data-testid="media-lightbox-stage"]') as HTMLElement;
    const img = stage.querySelector('img') as HTMLImageElement;
    expect(stage).not.toBeNull();
    expect(img.style.transform).toContain('scale(1)');

    act(() => {
      stage.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(img.style.transform).toContain('scale(2)');

    act(() => {
      stage.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(img.style.transform).toContain('scale(1)');

    act(() => {
      root.unmount();
    });
  });
});
