import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { DecodeText, GlyphSpinner, I18nProvider, describeFileType } from '@zavorth/ui';
import {
  THEME_PRESETS,
  importedThemesStore,
  importVsCodeThemeJson,
  parseVsCodeThemeJson,
  removeImportedTheme,
} from '../src/core/theme/CustomThemeBus';
import { UpdateNoticeCard } from '../src/presentation/shell/UpdateNoticeCard';

describe('Phase 1 — Native Theme Engine, File Icons & Micro-Interaction Primitives', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    localStorage.clear();
    importedThemesStore.set([]);
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  it('includes Zavorth signature palettes in THEME_PRESETS', () => {
    const ids = new Set(THEME_PRESETS.map((preset) => preset.id));
    expect(ids.has('phosphor-terminal')).toBe(true);
    expect(ids.has('amber-crt')).toBe(true);
    expect(ids.has('parchment-ink')).toBe(true);
    expect(ids.has('coastal-tide')).toBe(true);
    expect(ids.has('velvet-rose')).toBe(true);
    expect(ids.has('blueprint-cobalt')).toBe(true);
    expect(ids.has('slate-editorial')).toBe(true);
    expect(ids.has('matcha-studio')).toBe(true);
    expect(ids.has('carbon-mono')).toBe(true);
    expect(ids.has('sunset-synth')).toBe(true);
  });

  it('parses VS Code JSONC themes with comments, trailing commas, and alpha hex values', () => {
    const jsonc = `
      {
        // Author comment
        "name": "Studio Midnight",
        /* Block comment */
        "colors": {
          "editor.background": "#10141cff",
          "editor.foreground": "#e6edf3",
          "button.background": "#2f81f7",
        },
      }
    `;
    const parsed = parseVsCodeThemeJson(jsonc);
    expect(parsed).not.toBeNull();
    expect(parsed?.id).toBe('vscode-studio-midnight');
    expect(parsed?.mode).toBe('dark');
    expect(parsed?.background).toBe('#10141c');
    expect(parsed?.foreground).toBe('#e6edf3');
    expect(parsed?.accent).toBe('#2f81f7');

    const imported = importVsCodeThemeJson(jsonc);
    expect(imported?.id).toBe('vscode-studio-midnight');
    expect(importedThemesStore.get()).toHaveLength(1);

    removeImportedTheme('vscode-studio-midnight');
    expect(importedThemesStore.get()).toHaveLength(0);
  });

  it('resolves special filenames and modern extensions in describeFileType', () => {
    expect(describeFileType('Dockerfile').kind).toBe('Dockerfile');
    expect(describeFileType('src/app/Dockerfile.prod').kind).toBe('Dockerfile');
    expect(describeFileType('.env.production').kind).toBe('Environment variables');
    expect(describeFileType('SOUL.md').kind).toBe('Agent soul profile');
    expect(describeFileType('schema.prisma').kind).toBe('Prisma schema');
    expect(describeFileType('infra/main.tf').kind).toBe('Terraform config');
    expect(describeFileType('package.json').kind).toBe('Package manifest');
  });

  it('renders existing @zavorth/ui DecodeText and GlyphSpinner cleanly', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <div>
          <DecodeText text="Zavorth Ready" />
          <GlyphSpinner />
        </div>,
      );
    });
    expect(container.textContent).toBeTruthy();
    act(() => root.unmount());
  });

  it('expands grouped changelog sections inside UpdateNoticeCard', () => {
    const onDismiss = vi.fn();
    const root = createRoot(container);
    act(() => {
      root.render(
        <I18nProvider locale="en">
          <UpdateNoticeCard
            version="2.4.0"
            onDismiss={onDismiss}
            changelog={[
              { kind: 'added', label: 'Added', items: ['JSONC VS Code theme importer'] },
              { kind: 'fixed', label: 'Fixed', items: ['Gateway card spacing'] },
            ]}
          />
        </I18nProvider>,
      );
    });

    expect(container.querySelector('[data-testid="desktop-update-notes-body"]')).toBeNull();
    const toggle = container.querySelector(
      '[data-testid="desktop-update-notes-toggle"]',
    ) as HTMLButtonElement;
    expect(toggle).not.toBeNull();

    act(() => {
      toggle.click();
    });

    const notesBody = container.querySelector('[data-testid="desktop-update-notes-body"]');
    expect(notesBody).not.toBeNull();
    expect(notesBody?.textContent).toContain('JSONC VS Code theme importer');
    expect(notesBody?.textContent).toContain('Gateway card spacing');

    act(() => root.unmount());
  });
});
