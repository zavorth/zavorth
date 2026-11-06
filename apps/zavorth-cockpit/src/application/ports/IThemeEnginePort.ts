export type ThemeId = 'zavorth-dark' | 'zavorth-obsidian' | 'zavorth-midnight';

export interface IThemeEnginePort {
  getActiveTheme(): ThemeId;
  applyTheme(theme: ThemeId): void;
}
