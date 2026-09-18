import type { DesktopPreferences, ThemeSkinDefinition } from '@/domain/settings'
import { zavorthTheme, BUILTIN_THEMES } from '@/themes/presets'

export class DesktopSettingsApplicationService {
  getActiveSkin(): ThemeSkinDefinition {
    return {
      id: zavorthTheme.name,
      label: zavorthTheme.label,
      description: 'Default Zavorth emerald and dark void palette',
      palette: {
        name: zavorthTheme.name,
        primary: zavorthTheme.colors.primary,
        background: zavorthTheme.colors.background,
        surface: zavorthTheme.colors.card,
        accent: zavorthTheme.colors.accent,
        border: zavorthTheme.colors.border
      }
    }
  }

  listAvailableSkins(): string[] {
    return Object.keys(BUILTIN_THEMES)
  }
}

export const settingsApplicationService = new DesktopSettingsApplicationService()
