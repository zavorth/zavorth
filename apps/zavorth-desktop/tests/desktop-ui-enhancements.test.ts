import { describe, expect, it } from 'vitest';
import {
  createFollowIntentState,
  pauseFollowOnUserInput,
  reconcileFollowOnScroll,
  resumeFollowIntent,
  computeNextRevealedLength,
  snapToWordBoundary,
} from '@zavorth/ui/features/chat';
import { parseVsCodeThemeJson } from '../src/core/theme/CustomThemeBus';
import { formatPinSummary } from '../src/core/workspace/previewOverlayStore';
import { openUrlInEmbeddedBrowser } from '../src/core/workspace/surfaceNavigationStore';
import { closeSettings, settingsTabStore } from '../src/core/settings/SettingsBus';
import { activeSurfaceStore } from '../src/core/shell/SurfaceBus';

describe('Wave 1 UI & UX enhancements', () => {
  it('pauses auto-follow only on explicit user input and resumes near bottom', () => {
    const initial = createFollowIntentState();
    expect(initial.following).toBe(true);

    const paused = pauseFollowOnUserInput(initial, 'user-scroll');
    expect(paused.following).toBe(false);
    expect(paused.pauseReason).toBe('user-scroll');

    const stillPausedFar = reconcileFollowOnScroll(paused, 240);
    expect(stillPausedFar.following).toBe(false);

    const resumedNear = reconcileFollowOnScroll(paused, 40);
    expect(resumedNear.following).toBe(true);
    expect(resumedNear.pauseReason).toBeNull();

    const explicitResume = resumeFollowIntent();
    expect(explicitResume.following).toBe(true);
  });

  it('advances revealed streaming length smoothly on word boundaries', () => {
    const text = 'Hello Zavorth streaming reveal engine';
    const next = computeNextRevealedLength(0, text.length, 100, 120);
    expect(next).toBe(12);
    const snapped = snapToWordBoundary(text, next);
    expect(snapped).toBe(13);
    expect(text.slice(0, snapped)).toBe('Hello Zavorth');
  });

  it('parses VS Code theme JSON into a ThemePresetDefinition', () => {
    const raw = JSON.stringify({
      name: 'One Dark Pro Test',
      type: 'dark',
      colors: {
        'editor.background': '#282c34',
        'editor.foreground': '#abb2bf',
        'textLink.foreground': '#61afef',
      },
    });
    const preset = parseVsCodeThemeJson(raw);
    expect(preset).toEqual({
      id: 'vscode-one-dark-pro-test',
      name: 'One Dark Pro Test',
      mode: 'dark',
      background: '#282c34',
      foreground: '#abb2bf',
      accent: '#61afef',
    });
  });

  it('formats DOM-rich annotation pin summary cleanly', () => {
    const summary = formatPinSummary({
      id: 'annotate-1',
      number: 1,
      kind: 'element',
      note: 'Fix button contrast',
      pageUrl: 'http://localhost:5173',
      identity: {
        tagName: 'BUTTON',
        selector: 'button#submit.primary',
        elementText: 'Save Changes',
      },
    });
    expect(summary).toContain('<button>');
    expect(summary).toContain('button#submit.primary');
    expect(summary).toContain('Note: Fix button contrast');
    expect(summary).toContain('Text: "Save Changes"');
  });

  it('routes in-chat zavorth://settings/providers deep-links directly to SettingsBus', () => {
    closeSettings();
    const handled = openUrlInEmbeddedBrowser('zavorth://settings/providers');
    expect(handled).toBe(true);
    expect(activeSurfaceStore.get()).toBe('settings');
    expect(settingsTabStore.get()).toBe('providers');
    closeSettings();
  });
});
