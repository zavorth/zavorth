import { IThemeEnginePort, ThemeId } from '@application/ports/IThemeEnginePort';

const THEME_STORAGE_KEY = 'zavorth_cockpit_theme';

export class DocumentThemeAdapter implements IThemeEnginePort {
  public getActiveTheme(): ThemeId {
    if (typeof window === 'undefined') {
      return 'zavorth-dark';
    }
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    if (stored === 'zavorth-obsidian' || stored === 'zavorth-midnight') {
      return stored;
    }
    return 'zavorth-dark';
  }

  public applyTheme(theme: ThemeId): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // LocalStorage might fail in restricted iframe environments.
    }
  }
}
