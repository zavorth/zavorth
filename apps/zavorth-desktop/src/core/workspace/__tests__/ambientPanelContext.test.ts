import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildAmbientContextPreambleIfChanged,
  buildAmbientFingerprint,
  readActiveSurfaceWindow,
  registerAmbientSurfaceProvider,
  resetAmbientContextState,
  setActiveSidePanelState,
} from '../ambientPanelContext';

describe('ambientPanelContext', () => {
  beforeEach(() => {
    resetAmbientContextState();
  });

  it('returns null when the side panel is closed', async () => {
    registerAmbientSurfaceProvider('browser', () => ({
      surfaceKind: 'browser',
      title: 'GrapheneOS',
      uri: 'https://grapheneos.org/features',
      excerpt: 'Privacy mobile OS',
      fingerprint: 'fp-1',
    }));
    setActiveSidePanelState({ isOpen: false, activeTab: 'browser' });

    const result = await buildAmbientContextPreambleIfChanged('sess-1');
    expect(result).toBeNull();
  });

  it('injects compact context once and skips duplicate injection when unchanged (diff-only)', async () => {
    let currentTitle = 'Features overview | GrapheneOS';
    let currentExcerpt = 'GrapheneOS is a private and secure mobile operating system.';

    registerAmbientSurfaceProvider('browser', () => ({
      surfaceKind: 'browser',
      title: currentTitle,
      uri: 'https://grapheneos.org/features',
      excerpt: currentExcerpt,
      fingerprint: buildAmbientFingerprint({
        surfaceKind: 'browser',
        title: currentTitle,
        uri: 'https://grapheneos.org/features',
        excerpt: currentExcerpt,
      }),
    }));
    setActiveSidePanelState({ isOpen: true, activeTab: 'browser' });

    const first = await buildAmbientContextPreambleIfChanged('sess-1');
    expect(first).toContain('[Active Side-Panel Context (browser)]');
    expect(first).toContain('Title: Features overview | GrapheneOS');
    expect(first).toContain('Location: https://grapheneos.org/features');

    // Second turn with identical side-panel state -> 0 extra tokens
    const second = await buildAmbientContextPreambleIfChanged('sess-1');
    expect(second).toBeNull();

    // User navigates to another page -> injects updated diff
    currentTitle = 'FAQ | GrapheneOS';
    currentExcerpt = 'Frequently asked questions about supported Pixel devices.';
    const third = await buildAmbientContextPreambleIfChanged('sess-1');
    expect(third).toContain('Title: FAQ | GrapheneOS');
  });

  it('isolates fingerprints per session and caps long excerpts cleanly', async () => {
    const hugeText = 'word '.repeat(600);
    registerAmbientSurfaceProvider('studio', () => ({
      surfaceKind: 'studio',
      title: 'architecture.md',
      uri: '/repo/architecture.md',
      excerpt: hugeText,
      fingerprint: 'studio-huge',
    }));
    setActiveSidePanelState({ isOpen: true, activeTab: 'studio' });

    const s1 = await buildAmbientContextPreambleIfChanged('sess-A');
    const s2 = await buildAmbientContextPreambleIfChanged('sess-B');

    expect(s1).not.toBeNull();
    expect(s2).not.toBeNull();
    expect((s1 ?? '').length).toBeLessThan(1500);
  });

  it('degrades gracefully when a surface provider throws', async () => {
    registerAmbientSurfaceProvider('browser', () => {
      throw new Error('webview destroyed');
    });
    setActiveSidePanelState({ isOpen: true, activeTab: 'browser' });

    const result = await buildAmbientContextPreambleIfChanged('sess-err');
    expect(result).toBeNull();
  });

  it('paginates full surface content on demand via readActiveSurfaceWindow', async () => {
    const fullText = 'A'.repeat(2000) + 'B'.repeat(2000) + 'C'.repeat(500);
    registerAmbientSurfaceProvider('studio', () => ({
      surfaceKind: 'studio',
      title: 'spec.md',
      uri: '/repo/spec.md',
      excerpt: fullText.slice(0, 1200),
      fullText,
      fingerprint: 'fp-window',
    }));
    setActiveSidePanelState({ isOpen: true, activeTab: 'studio' });

    const page1 = await readActiveSurfaceWindow({ offset: 0, limit: 2000 });
    expect(page1).not.toBeNull();
    expect(page1?.totalChars).toBe(4500);
    expect(page1?.length).toBe(2000);
    expect(page1?.hasMore).toBe(true);
    expect(page1?.content).toBe('A'.repeat(2000));

    const page2 = await readActiveSurfaceWindow({ offset: 2000, limit: 2000 });
    expect(page2?.content).toBe('B'.repeat(2000));
    expect(page2?.hasMore).toBe(true);

    const page3 = await readActiveSurfaceWindow({ offset: 4000, limit: 2000 });
    expect(page3?.content).toBe('C'.repeat(500));
    expect(page3?.hasMore).toBe(false);
  });
});
