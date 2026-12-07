// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  I18nProvider,
  RichMessageBody,
  extractMapCoordinates,
  extractYouTubeVideoId,
  parseMermaidGraph,
  sanitizeSvgMarkup,
} from '@zavorth/ui';
import { OperatorAccountPopover } from '@/presentation/zones/sidebar/OperatorAccountPopover';
import { VoiceWaveformBar, advanceWaveformSamples } from '@/presentation/zones/composer/VoiceWaveformBar';
import { WorkingIndicator } from '@/presentation/zones/workspace/WorkingIndicator';
import { GuidedTourOverlay } from '@/presentation/zones/chrome/GuidedTourOverlay';
import {
  $guidedTourActive,
  $guidedTourStepIndex,
  finishGuidedTour,
  startGuidedTour,
} from '@/core/shell/guidedTourStore';
import { profilesRegistryStore } from '@/core/shell/LayoutBus';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(ui: React.ReactElement): { container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(<I18nProvider locale="pt">{ui}</I18nProvider>);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root?.unmount();
      });
      container.remove();
    },
  };
}

describe('Phase 5 — Modern Operator Menu, Waveform, Rich Embeds, Working Indicator & Guided Tour', () => {
  const cleanups: Array<() => void> = [];

  beforeEach(() => {
    vi.restoreAllMocks();
    finishGuidedTour();
    profilesRegistryStore.set([
      { id: 'default', label: 'Local Host', url: 'ws://127.0.0.1:18789', isDefault: true, kind: 'local' },
    ]);
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it('renders Cockpit-style OperatorAccountPopover with aligned menu rows, theme switch and Guided Tour trigger', () => {
    const onClose = vi.fn();
    const onOpenPetDex = vi.fn();
    const { container, unmount } = mount(
      <OperatorAccountPopover
        isOpen={true}
        onClose={onClose}
        onOpenPetDex={onOpenPetDex}
        displayName="Zavorth Operator"
        handle="@operator"
      />,
    );
    cleanups.push(unmount);

    expect(container.querySelector('[data-testid="operator-account-popover"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="operator-menu-profile"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="operator-menu-pet-dex"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="operator-menu-machines"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="operator-menu-usage"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="operator-menu-artifacts"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="operator-build-chip"]')).not.toBeNull();

    const themeBtn = container.querySelector('[data-testid="operator-theme-toggle"]') as HTMLButtonElement;
    expect(themeBtn).not.toBeNull();
    act(() => themeBtn.click());

    const tourBtn = container.querySelector('[data-testid="operator-menu-tour"]') as HTMLButtonElement;
    act(() => tourBtn.click());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect($guidedTourActive.get()).toBe(true);
  });

  it('renders live VoiceWaveformBar with rolling samples, cancel and confirm buttons', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const rolled = advanceWaveformSamples(Array(10).fill(0.1), 0.8, 3);
    expect(rolled).toHaveLength(10);
    expect(rolled[9]).toBeGreaterThan(0.4);

    const { container, unmount } = mount(
      <VoiceWaveformBar active={true} onConfirm={onConfirm} onCancel={onCancel} />,
    );
    cleanups.push(unmount);

    expect(container.querySelector('[data-testid="composer-voice-waveform"]')).not.toBeNull();
    const cancelBtn = container.querySelector('[data-testid="composer-voice-cancel"]') as HTMLButtonElement;
    const stopBtn = container.querySelector('[data-testid="composer-voice-stop"]') as HTMLButtonElement;
    act(() => cancelBtn.click());
    expect(onCancel).toHaveBeenCalledTimes(1);
    act(() => stopBtn.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('parses Mermaid, sanitizes SVG safely, and parses YouTube & Map URLs in RichMessageBody', () => {
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();

    const coords = extractMapCoordinates('https://www.openstreetmap.org/#map=14/-23.5505/-46.6333');
    expect(coords?.lat).toBeCloseTo(-23.5505, 4);
    expect(coords?.lng).toBeCloseTo(-46.6333, 4);
    expect(extractMapCoordinates('https://www.openstreetmap.org/#map=14/120/200')).toBeNull();

    const sanitized = sanitizeSvgMarkup(
      '<svg viewBox="0 0 10 10"><script>alert(1)</script><circle onclick="evil()" cx="5" cy="5" r="4" /></svg>',
    );
    expect(sanitized).not.toBeNull();
    expect(sanitized).not.toContain('<script');
    expect(sanitized).not.toContain('onclick');

    const graph = parseMermaidGraph('flowchart LR\n  A[User] --> B[Gateway]\n  B -->|RPC| C[Agent]');
    expect(graph.nodes).toHaveLength(3);
    expect(graph.edges).toHaveLength(2);

    const content = [
      '```mermaid',
      'flowchart LR',
      '  A[Desktop] --> B[Gateway]',
      '```',
      '',
      '```svg',
      '<svg width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16" /></svg>',
      '```',
      '',
      'https://youtu.be/dQw4w9WgXcQ',
      '',
      'https://www.openstreetmap.org/#map=13/-23.5505/-46.6333',
    ].join('\n');

    const { container, unmount } = mount(<RichMessageBody content={content} />);
    cleanups.push(unmount);

    expect(container.querySelector('[data-testid="rich-embed-mermaid"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rich-embed-mermaid-svg"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rich-embed-svg"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rich-embed-youtube"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="rich-embed-map"]')).not.toBeNull();
  });

  it('renders WorkingIndicator with active tool badge and advances GuidedTourOverlay steps', () => {
    const { container: wiContainer, unmount: wiUnmount } = mount(
      <WorkingIndicator active={true} phase="tools" activeToolName="remote_shell" />,
    );
    cleanups.push(wiUnmount);
    const wi = wiContainer.querySelector('[data-testid="working-indicator"]');
    expect(wi?.textContent).toContain('remote_shell');

    act(() => startGuidedTour());
    const { container: tourContainer, unmount: tourUnmount } = mount(<GuidedTourOverlay />);
    cleanups.push(tourUnmount);

    expect(tourContainer.querySelector('[data-testid="guided-tour-card"]')).not.toBeNull();
    expect($guidedTourStepIndex.get()).toBe(0);

    const nextBtn = tourContainer.querySelector('[data-testid="guided-tour-next"]') as HTMLButtonElement;
    act(() => nextBtn.click());
    expect($guidedTourStepIndex.get()).toBe(1);

    const closeBtn = tourContainer.querySelector('[data-testid="guided-tour-close"]') as HTMLButtonElement;
    act(() => closeBtn.click());
    expect($guidedTourActive.get()).toBe(false);
  });
});
