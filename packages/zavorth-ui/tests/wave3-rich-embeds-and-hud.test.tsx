// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllEmbedConsents,
  getEmbedConsentHosts,
  HudSurface,
  I18nProvider,
  resolveRichEmbedTarget,
  RichDiagramEmbed,
  RichUrlEmbedCard,
  setEmbedHostConsent,
} from '../src';

describe('Wave 3 - 8-provider rich embeds, per-host consent, diagram zoom & HUD privacy controls', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('resolves all 8 rich embed providers cleanly', () => {
    expect(resolveRichEmbedTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.provider).toBe('youtube');
    expect(resolveRichEmbedTarget('https://vimeo.com/12345678')?.provider).toBe('vimeo');
    expect(resolveRichEmbedTarget('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC')?.provider).toBe('spotify');
    expect(resolveRichEmbedTarget('https://x.com/user/status/1234567890')?.provider).toBe('twitter');
    expect(resolveRichEmbedTarget('https://www.instagram.com/p/ABC123xyz/')?.provider).toBe('instagram');
    expect(resolveRichEmbedTarget('https://www.tiktok.com/@zavorth/video/987654321')?.provider).toBe('tiktok');
    expect(resolveRichEmbedTarget('https://www.pinterest.com/pin/1234567890/')?.provider).toBe('pinterest');
    expect(
      resolveRichEmbedTarget('https://www.openstreetmap.org/#map=14/-23.5505/-46.6333')?.provider,
    ).toBe('map');
  });

  it('persists per-host consent in localStorage and auto-loads subsequent matching cards', () => {
    expect(getEmbedConsentHosts()).toEqual([]);

    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <RichUrlEmbedCard url="https://vimeo.com/76979871" />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('iframe')).toBeNull();
    const trustBtn = container.querySelector('[data-testid="rich-embed-trust-host-btn"]') as HTMLButtonElement;
    expect(trustBtn).not.toBeNull();

    act(() => {
      trustBtn.click();
    });

    expect(getEmbedConsentHosts()).toContain('vimeo.com');
    expect(container.querySelector('iframe')).not.toBeNull();

    setEmbedHostConsent('open.spotify.com', true);
    expect(getEmbedConsentHosts()).toEqual(['open.spotify.com', 'vimeo.com']);
    clearAllEmbedConsents();
    expect(getEmbedConsentHosts()).toEqual([]);

    act(() => {
      root.unmount();
    });
  });

  it('supports interactive zoom scaling on RichDiagramEmbed and redact toggle on HudSurface', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <div>
            <RichDiagramEmbed kind="mermaid" code={'graph TD\nA[Start] --> B[Finish]'} />
            <HudSurface state="visible" clickThrough />
          </div>
        </I18nProvider>,
      );
    });

    const zoomOutBtn = container.querySelector('[data-testid="rich-diagram-zoom-out"]') as HTMLButtonElement;
    const zoomInBtn = container.querySelector('[data-testid="rich-diagram-zoom-in"]') as HTMLButtonElement;
    expect(zoomOutBtn).not.toBeNull();
    expect(zoomInBtn).not.toBeNull();

    act(() => {
      zoomInBtn.click();
    });
    expect(container.textContent).toContain('125%');

    act(() => {
      zoomOutBtn.click();
    });
    expect(container.textContent).toContain('100%');

    const hudEl = container.querySelector('[data-testid="floating-surface-hud"]') as HTMLElement;
    expect(hudEl.getAttribute('data-click-through')).toBe('true');
    expect(hudEl.getAttribute('data-redacted')).toBe('false');

    const redactBtn = container.querySelector('[data-testid="hud-redact-button"]') as HTMLButtonElement;
    act(() => {
      redactBtn.click();
    });
    expect(hudEl.getAttribute('data-redacted')).toBe('true');

    act(() => {
      root.unmount();
    });
  });
});
